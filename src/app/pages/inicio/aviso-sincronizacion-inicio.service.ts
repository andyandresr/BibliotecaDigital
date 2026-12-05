import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject } from 'rxjs';

import type { EstadoSincronizacion } from '../../core/models/sincronizacion.model';
import { SincronizacionService } from '../../core/services/sincronizacion.service';

const DURACION_AVISO_MS = 6_000;

@Injectable({ providedIn: 'root' })
export class AvisoSincronizacionInicioService {
  private readonly sincronizacion = inject(SincronizacionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmacionesRecientes = new BehaviorSubject(0);
  readonly confirmacionesRecientes$ = this.confirmacionesRecientes.asObservable();

  private iniciado = false;
  private ultimoTotalSesion = 0;
  private confirmadasEnLote = 0;
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    this.destroyRef.onDestroy(() => this.ocultar());

    this.sincronizacion.estado$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(estado => this.actualizarAviso(estado));
  }

  private actualizarAviso(estado: EstadoSincronizacion): void {
    this.confirmadasEnLote += Math.max(0, estado.confirmadasEnSesion - this.ultimoTotalSesion);
    this.ultimoTotalSesion = estado.confirmadasEnSesion;

    if (estado.sincronizando || estado.pendientes > 0 || estado.error) {
      this.ocultar();
      return;
    }

    if (this.confirmadasEnLote === 0) return;

    this.confirmacionesRecientes.next(this.confirmadasEnLote);
    this.confirmadasEnLote = 0;
    if (this.temporizador !== null) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.ocultar(), DURACION_AVISO_MS);
  }

  private ocultar(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
    if (this.confirmacionesRecientes.value > 0) this.confirmacionesRecientes.next(0);
  }
}
