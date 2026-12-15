import { DOCUMENT } from '@angular/common';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { effect, inject, Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly documento = inject(DOCUMENT);
  private readonly oscuroActivo = signal(this.leerPreferencia());
  readonly oscuro = this.oscuroActivo.asReadonly();

  constructor() {
    effect(() => {
      const oscuro = this.oscuro();
      this.documento.documentElement.classList.toggle('ion-palette-dark', oscuro);
      if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('StatusBar')) {
        void StatusBar.setStyle({ style: oscuro ? Style.Dark : Style.Light }).catch(() => undefined);
      }
    });
  }

  cambiar(oscuro: boolean): void {
    this.oscuroActivo.set(oscuro);
    try { localStorage.setItem('bookshelf-tema', oscuro ? 'oscuro' : 'claro'); } catch { return; }
  }

  private leerPreferencia(): boolean {
    try {
      const guardado = localStorage.getItem('bookshelf-tema');
      return guardado ? guardado === 'oscuro' : globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
    } catch {
      return false;
    }
  }
}

