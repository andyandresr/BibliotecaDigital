import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';

import type { EstadoSincronizacion } from '../../core/models/sincronizacion.model';
import { SincronizacionService } from '../../core/services/sincronizacion.service';

import { AvisoSincronizacionInicioService } from './aviso-sincronizacion-inicio.service';

describe('AvisoSincronizacionInicioService', () => {
  let estado: BehaviorSubject<EstadoSincronizacion>;
  let aviso: AvisoSincronizacionInicioService;
  let visibles: number;

  beforeEach(() => {
    vi.useFakeTimers();
    estado = new BehaviorSubject<EstadoSincronizacion>({
      conectado: true,
      sincronizando: false,
      pendientes: 0,
      confirmadas: 18,
      confirmadasEnSesion: 0,
      error: '',
    });
    TestBed.configureTestingModule({
      providers: [{ provide: SincronizacionService, useValue: { estado$: estado } }],
    });
    aviso = TestBed.inject(AvisoSincronizacionInicioService);
    aviso.iniciar();
    aviso.confirmacionesRecientes$.subscribe(numero => { visibles = numero; });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  const actualizar = (cambios: Partial<EstadoSincronizacion>) =>
    estado.next({ ...estado.value, ...cambios });

  it('no muestra confirmaciones antiguas al abrir la app', () => {
    expect(visibles).toBe(0);
    actualizar({ conectado: false });
    actualizar({ conectado: true });
    expect(visibles).toBe(0);
  });

  it('solo muestra el lote nuevo durante seis segundos aunque se vuelva a abrir Inicio', () => {
    actualizar({ pendientes: 2, sincronizando: true });
    actualizar({ pendientes: 1, confirmadas: 19, confirmadasEnSesion: 1 });
    expect(visibles).toBe(0);
    actualizar({ pendientes: 0, confirmadas: 20, confirmadasEnSesion: 2 });
    expect(visibles).toBe(0);

    actualizar({ sincronizando: false });
    expect(visibles).toBe(2);
    vi.advanceTimersByTime(5999);
    const observadorTardio = vi.fn();
    aviso.confirmacionesRecientes$.subscribe(observadorTardio);
    expect(observadorTardio).toHaveBeenLastCalledWith(2);

    vi.advanceTimersByTime(1);
    expect(visibles).toBe(0);
    expect(observadorTardio).toHaveBeenLastCalledWith(0);
  });

  it('no anuncia sincronización completada si quedan operaciones por confirmar', () => {
    actualizar({ pendientes: 2, sincronizando: true });
    actualizar({ pendientes: 1, confirmadas: 19, confirmadasEnSesion: 1 });
    actualizar({ sincronizando: false, error: 'Sigue pendiente' });
    vi.advanceTimersByTime(10_000);
    expect(visibles).toBe(0);

    actualizar({ pendientes: 1, sincronizando: true, error: '' });
    actualizar({ pendientes: 0, confirmadas: 20, confirmadasEnSesion: 2 });
    actualizar({ sincronizando: false });
    expect(visibles).toBe(2);
  });
});
