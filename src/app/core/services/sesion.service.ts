import { Injectable, signal } from '@angular/core';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly sesion = signal<Session | null>(null);
  private readonly habilitado = signal(false);
  private cliente?: SupabaseClient;
  private cambiando = false;

  readonly disponible = this.habilitado.asReadonly();
  readonly usuario = () => this.sesion()?.user ?? null;
  readonly identificado = () => this.usuario() !== null;

  async inicializar(): Promise<void> {
    try {
      const respuesta = await fetch('/assets/supabase.config.json', {
        signal: AbortSignal.timeout(4000),
      });
      if (!respuesta.ok) return;
      const config = await respuesta.json() as { url?: string; publishableKey?: string };
      if (!config.url || !config.publishableKey?.startsWith('sb_publishable_')) return;
      const destino = new URL(config.url);
      if (destino.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(destino.hostname)
        || destino.username || destino.password || destino.port
        || destino.pathname !== '/' || destino.search || destino.hash) return;

      this.cliente = createClient(destino.origin, config.publishableKey, {
        auth: { detectSessionInUrl: false, storageKey: 'bookshelf_supabase_session_v1' }
      });
      this.habilitado.set(true);
      const { data } = await this.cliente.auth.getSession();
      this.sesion.set(data.session);
      this.cliente.auth.onAuthStateChange((evento, sesion) => {
        if (this.cambiando) return;
        if ((sesion?.user.id ?? null) !== (this.usuario()?.id ?? null)) {
          location.replace('/tabs/inicio');
        } else if (evento !== 'INITIAL_SESSION') {
          this.sesion.set(sesion);
        }
      });
    } catch {
      this.sesion.set(null);
    }
  }

  async iniciar(correo: string, password: string): Promise<void> {
    if (!this.cliente) throw new Error('La prueba de inicio de sesión aún no está conectada a Supabase.');
    this.cambiando = true;
    try {
      const { data, error } = await this.cliente.auth.signInWithPassword({
        email: correo.trim(), password,
      });
      if (error || !data.session) {
        throw new Error(error?.status === 400 || error?.status === 401
          ? 'No se pudo iniciar sesión. Revisa el correo, la contraseña o la confirmación de la cuenta.'
          : 'No se pudo conectar con Supabase. Inténtalo de nuevo.');
      }
      location.replace('/tabs/inicio');
    } finally {
      this.cambiando = false;
    }
  }

  async cerrar(): Promise<void> {
    if (!this.cliente) return;
    this.cambiando = true;
    try {
      const { error } = await this.cliente.auth.signOut({ scope: 'local' });
      if (error) throw new Error('No se pudo cerrar la sesión. Comprueba la conexión y vuelve a intentar.');
      location.replace('/tabs/inicio');
    } finally {
      this.cambiando = false;
    }
  }
}
