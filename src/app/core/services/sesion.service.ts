import { Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly sesion = signal<Session | null>(null);
  private readonly habilitado = signal(false);
  private cliente?: SupabaseClient;
  private cambiando = false;

  readonly disponible = this.habilitado.asReadonly();
  readonly errorEnlace = signal('');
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
        auth: { detectSessionInUrl: false, flowType: 'pkce', storageKey: 'bookshelf_supabase_session_v1' }
      });
      this.habilitado.set(true);
      const { data } = await this.cliente.auth.getSession();
      this.sesion.set(data.session);
      if (Capacitor.getPlatform() === 'android') {
        await App.addListener('appUrlOpen', evento => { void this.validarEnlace(evento.url); });
        const arranque = await App.getLaunchUrl();
        if (arranque?.url) void this.validarEnlace(arranque.url);
      } else if (location.pathname === '/login' && new URLSearchParams(location.search).has('code')) {
        void this.validarEnlace(location.href);
      }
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

  async registrar(nombre: string, correo: string, password: string): Promise<void> {
    if (!this.cliente) throw new Error('El registro aún no está conectado a Supabase.');
    const fullName = nombre.trim();
    if (!fullName || fullName.length > 70) throw new Error('Escribe el nombre que quieres mostrar.');
    this.cambiando = true;
    try {
      const { data, error } = await this.cliente.auth.signUp({
        email: correo.trim().toLowerCase(),
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: Capacitor.getPlatform() === 'android'
            ? 'com.bookshelf.andyandresr://auth/confirm'
            : location.origin + '/login',
        },
      });
      if (error) {
        if (error.code === 'email_address_not_authorized') {
          throw new Error('Este correo no está habilitado en el proyecto de prueba.');
        }
        if (error.status === 429) throw new Error('Espera unos minutos antes de intentarlo otra vez.');
        if (error.code === 'weak_password') throw new Error('Escoge una contraseña más segura.');
        throw new Error('No se pudo completar el registro. Revisa tus datos o intenta más tarde.');
      }
      if (data.session) location.replace('/tabs/inicio');
    } finally {
      this.cambiando = false;
    }
  }

  private async validarEnlace(valor: string): Promise<void> {
    if (!this.cliente || this.cambiando || this.identificado()) return;
    let destino: URL;
    try { destino = new URL(valor); } catch { return; }
    const nativo = Capacitor.getPlatform() === 'android';
    if (nativo ? destino.protocol !== 'com.bookshelf.andyandresr:' ||
      destino.host !== 'auth' || destino.pathname !== '/confirm'
      : destino.origin !== location.origin || destino.pathname !== '/login') return;
    const codigo = destino.searchParams.get('code');
    if (!codigo || !/^[a-z0-9-]{12,180}$/i.test(codigo)) return;
    this.cambiando = true;
    try {
      const { data, error } = await this.cliente.auth.exchangeCodeForSession(codigo);
      if (error || !data.session) {
        this.errorEnlace.set('Si ya confirmaste tu correo, inicia sesión con tu contraseña.');
        if (!nativo) history.replaceState(null, '', '/login');
        return;
      }
      location.replace('/tabs/inicio');
    } catch {
      this.errorEnlace.set('No se pudo abrir el enlace. Prueba iniciar sesión con tu contraseña.');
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
