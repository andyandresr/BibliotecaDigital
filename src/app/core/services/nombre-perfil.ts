export function clavePerfilLocal(id?: string): string {
  return id ? 'bookshelf_perfil_local_v1:' + id : 'bookshelf_perfil_local_v1';
}

export function nombreDeCuenta(datos?: Record<string, unknown>): string {
  for (const campo of ['full_name', 'first_name', 'given_name', 'name', 'display_name']) {
    const valor = datos?.[campo];
    if (typeof valor === 'string' && valor.trim()) return valor.trim().slice(0, 70);
  }
  return '';
}

export function nombreDePerfilLocal(id: string): string {
  try {
    const nombre: unknown = JSON.parse(localStorage.getItem(clavePerfilLocal(id)) ?? 'null')?.nombre;
    return typeof nombre === 'string' ? nombre.trim().slice(0, 70) : '';
  } catch {
    return '';
  }
}
