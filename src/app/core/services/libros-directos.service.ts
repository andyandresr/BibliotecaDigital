import { Injectable } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface LibroLocal {
  id: string;
  nombre: string;
  bytes: number;
  tipo: 'application/pdf' | 'application/epub+zip';
}

export interface EquipoDirecto {
  id: string;
  nombre: string;
}

export interface OfertaLibro {
  sesion: string;
  nombre: string;
  bytes: number;
}

interface BookShelfDirect {
  preparar(): Promise<void>;
  ajustes(): Promise<void>;
  importar(): Promise<{ cancelado?: boolean; archivo?: LibroLocal }>;
  listar(): Promise<{ archivos: LibroLocal[] }>;
  abrir(args: { id: string }): Promise<void>;
  buscar(): Promise<{ dispositivos: EquipoDirecto[] }>;
  recibir(): Promise<{ archivo: LibroLocal }>;
  enviar(args: { id: string; dispositivo: string }): Promise<void>;
  responder(args: { sesion: string; aceptar: boolean }): Promise<void>;
  cancelar(): Promise<void>;
  addListener(event: 'oferta', callback: (offer: OfertaLibro) => void): Promise<PluginListenerHandle>;
}

const direct = registerPlugin<BookShelfDirect>('BookShelfDirect');

@Injectable({ providedIn: 'root' })
export class LibrosDirectosService {
  get disponible(): boolean {
    return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('BookShelfDirect');
  }

  async preparar(): Promise<void> { await direct.preparar(); }
  async ajustes(): Promise<void> { await direct.ajustes(); }
  async listar(): Promise<LibroLocal[]> { return (await direct.listar()).archivos; }
  async importar(): Promise<LibroLocal | null> { return (await direct.importar()).archivo ?? null; }
  async abrir(id: string): Promise<void> { await direct.abrir({ id }); }
  async buscar(): Promise<EquipoDirecto[]> { return (await direct.buscar()).dispositivos; }
  async recibir(): Promise<LibroLocal> { return (await direct.recibir()).archivo; }
  async enviar(id: string, dispositivo: string): Promise<void> { await direct.enviar({ id, dispositivo }); }
  async responder(sesion: string, aceptar: boolean): Promise<void> { await direct.responder({ sesion, aceptar }); }
  async cancelar(): Promise<void> { if (this.disponible) await direct.cancelar(); }
  escuchar(callback: (oferta: OfertaLibro) => void): Promise<PluginListenerHandle> {
    return direct.addListener('oferta', callback);
  }
}
