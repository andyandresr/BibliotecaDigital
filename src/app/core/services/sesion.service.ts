import { Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

import { mensajeAcceso, mensajeRegistro } from './errores-auth';

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly sesion = signal<Session | null>(null);
  private readonly habilitado = signal(false);
  private cliente?: SupabaseClient;
  private cambiando = false;
  private arranque?: Promise<void>;

  readonly disponible = this.habilitado.asReadonly();
  readonly errorEnlace = signal('');
  readonly usuario = () => this.sesion()?.user ?? null;
  readonly identificado = () => this.usuario() !== null;

  inicializar(): Promise<void> {
    return this.arranque ??= this.configurar();
  }

  private async configurar(): Promise<void> {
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
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
          flowType: 'pkce',
          storageKey: 'bookshelf_supabase_session_v1'
        }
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
      void this.prepararEnlaces().catch(() => undefined);
    } catch {
      this.sesion.set(null);
    }
  }

  private async prepararEnlaces(): Promise<void> {
    if (Capacitor.getPlatform() === 'android') {
      await App.addListener('appUrlOpen', evento => { void this.validarEnlace(evento.url); });
      const arranque = await App.getLaunchUrl();
      if (arranque?.url) void this.validarEnlace(arranque.url);
    } else if (location.pathname === '/login' && new URLSearchParams(location.search).has('code')) {
      void this.validarEnlace(location.href);
    }
  }

  async confirmarFavorito(operacion: {
    id: string;
    accion: 'agregar' | 'quitar';
    libroId?: string;
    titulo?: string;
    autor?: string;
  }): Promise<string> {
    const cliente = this.cliente;
    if (!cliente || !this.identificado()) throw new Error('Inicia sesión para sincronizar tus favoritos.');
    const { data, error } = await cliente.rpc('bookshelf_sync_favorite', {
      p_operation_id: operacion.id,
      p_action: operacion.accion,
      p_book_id: operacion.libroId ?? null,
      p_title: operacion.titulo ?? null,
      p_author: operacion.autor ?? null
    }).abortSignal(AbortSignal.timeout(9000));
    if (error || typeof data !== 'string' || !Number.isFinite(Date.parse(data))) {
      throw new Error('Supabase no confirmó el favorito.');
    }
    return data;
  }

  async confirmarPrestamo(id: string, accion: 'registrar' | 'devolver', prestamo: object): Promise<string> {
    const cliente = this.cliente;
    if (!cliente || !this.identificado()) throw new Error('Inicia sesión para sincronizar tus préstamos.');
    const { data, error } = await cliente.rpc('bookshelf_sync_loan', {
      p_operation_id: id,
      p_action: accion,
      p_loan: prestamo
    }).abortSignal(AbortSignal.timeout(9000));
    if (error || typeof data !== 'string' || !Number.isFinite(Date.parse(data))) {
      throw new Error('Supabase no confirmó el préstamo.');
    }
    return data;
  }

  async iniciar(correo: string, password: string): Promise<void> {
    await this.inicializar();
    if (!this.cliente) throw new Error('La prueba de inicio de sesión aún no está conectada a Supabase.');
    this.cambiando = true;
    try {
      const { data, error } = await this.cliente.auth.signInWithPassword({
        email: correo.trim(), password,
      });
      if (error || !data.session) {
        throw new Error(mensajeAcceso(error));
      }
      location.replace('/tabs/inicio');
    } finally {
      this.cambiando = false;
    }
  }

  async registrar(nombre: string, correo: string, password: string): Promise<void> {
    await this.inicializar();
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
      if (error) throw new Error(mensajeRegistro(error));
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
