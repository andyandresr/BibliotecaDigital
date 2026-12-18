begin;
create table if not exists public.bookshelf_loans (
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id text not null check (length(loan_id) between 1 and 180),
  status text not null check (status in ('Activo','Por devolver','Devuelto')),
  details jsonb not null check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 4096),
  updated_at timestamptz not null default now(),
  primary key (user_id, loan_id)
);
create table if not exists public.bookshelf_loan_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id text not null check (length(operation_id) between 1 and 100),
  received_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);
alter table public.bookshelf_loans enable row level security;
alter table public.bookshelf_loan_receipts enable row level security;
revoke all on public.bookshelf_loans, public.bookshelf_loan_receipts from public, anon, authenticated;
grant select, insert, update on public.bookshelf_loans to authenticated;
grant select, insert on public.bookshelf_loan_receipts to authenticated;
create policy bookshelf_loans_own on public.bookshelf_loans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy bookshelf_loan_receipts_select on public.bookshelf_loan_receipts for select to authenticated
  using (user_id = (select auth.uid()));
create policy bookshelf_loan_receipts_insert on public.bookshelf_loan_receipts for insert to authenticated
  with check (user_id = (select auth.uid()));
create or replace function public.bookshelf_sync_loan(
  p_operation_id text, p_action text, p_loan jsonb
) returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_received timestamptz;
  v_loan text := p_loan->>'id';
  v_status text := p_loan->>'estado';
begin
  if v_user is null then raise exception 'Authenticated reader required' using errcode='42501'; end if;
  if p_operation_id is null or length(p_operation_id) not between 1 and 100
    or p_action is null or p_action not in ('registrar','devolver')
    or p_loan is null or jsonb_typeof(p_loan) <> 'object' or octet_length(p_loan::text) > 4096
    or v_loan is null or length(v_loan) not between 1 and 180
    or v_status is null or v_status not in ('Activo','Por devolver','Devuelto')
    or (p_action='devolver' and v_status<>'Devuelto')
    or (p_action='registrar' and v_status='Devuelto')
    or coalesce(length(p_loan->>'titulo'),0) not between 1 and 350
    or coalesce(length(p_loan->>'autor'),0) not between 1 and 350
  then raise exception 'Invalid loan operation' using errcode='22023'; end if;
  insert into public.bookshelf_loan_receipts (user_id,operation_id)
  values (v_user,p_operation_id) on conflict do nothing returning received_at into v_received;
  if v_received is null then
    select received_at into v_received from public.bookshelf_loan_receipts where user_id=v_user and operation_id=p_operation_id;
    return v_received;
  end if;
  insert into public.bookshelf_loans as actual (user_id,loan_id,status,details,updated_at)
  values (v_user,v_loan,v_status,p_loan,v_received)
  on conflict (user_id,loan_id) do update set status=excluded.status,details=excluded.details,updated_at=excluded.updated_at
  where actual.status <> 'Devuelto' or excluded.status = 'Devuelto';
  return v_received;
end;
$$;
revoke all on function public.bookshelf_sync_loan(text,text,jsonb) from public, anon;
grant execute on function public.bookshelf_sync_loan(text,text,jsonb) to authenticated;
commit;
