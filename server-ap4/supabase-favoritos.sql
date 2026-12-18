begin;

create table if not exists public.bookshelf_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null check (length(book_id) between 1 and 180),
  title text not null check (length(title) between 1 and 350),
  author text not null check (length(author) between 1 and 350),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table if not exists public.bookshelf_favorite_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id text not null check (length(operation_id) between 1 and 100),
  received_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

alter table public.bookshelf_favorites enable row level security;
alter table public.bookshelf_favorite_receipts enable row level security;

revoke all on public.bookshelf_favorites, public.bookshelf_favorite_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.bookshelf_favorites to authenticated;
grant select, insert on public.bookshelf_favorite_receipts to authenticated;

drop policy if exists bookshelf_favorites_own on public.bookshelf_favorites;
create policy bookshelf_favorites_own on public.bookshelf_favorites for all
to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists bookshelf_receipts_select_own on public.bookshelf_favorite_receipts;
create policy bookshelf_receipts_select_own on public.bookshelf_favorite_receipts for select
to authenticated using (user_id = (select auth.uid()));

drop policy if exists bookshelf_receipts_insert_own on public.bookshelf_favorite_receipts;
create policy bookshelf_receipts_insert_own on public.bookshelf_favorite_receipts for insert
to authenticated with check (user_id = (select auth.uid()));

create or replace function public.bookshelf_sync_favorite(
  p_operation_id text,
  p_action text,
  p_book_id text,
  p_title text,
  p_author text
) returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_received timestamptz;
begin
  if v_user is null then
    raise exception 'Authenticated reader required' using errcode = '42501';
  end if;
  if p_operation_id is null or length(p_operation_id) not between 1 and 100
    or p_action is null or p_action not in ('agregar', 'quitar')
    or (p_book_id is not null and length(p_book_id) not between 1 and 180)
    or (p_action = 'agregar' and (p_book_id is null
      or p_title is null or length(p_title) not between 1 and 350
      or p_author is null or length(p_author) not between 1 and 350)) then
    raise exception 'Invalid favorite operation' using errcode = '22023';
  end if;

  insert into public.bookshelf_favorite_receipts (user_id, operation_id)
    values (v_user, p_operation_id)
    on conflict do nothing
    returning received_at into v_received;

  if v_received is null then
    select received_at into v_received
      from public.bookshelf_favorite_receipts
      where user_id = v_user and operation_id = p_operation_id;
    return v_received;
  end if;

  if p_action = 'agregar' then
    insert into public.bookshelf_favorites (user_id, book_id, title, author, updated_at)
      values (v_user, p_book_id, p_title, p_author, v_received)
      on conflict (user_id, book_id) do update
      set title = excluded.title, author = excluded.author, updated_at = excluded.updated_at;
  elsif p_book_id is not null then
    delete from public.bookshelf_favorites where user_id = v_user and book_id = p_book_id;
  end if;
  return v_received;
end;
$$;

revoke all on function public.bookshelf_sync_favorite(text, text, text, text, text) from public, anon;
grant execute on function public.bookshelf_sync_favorite(text, text, text, text, text) to authenticated;

commit;
