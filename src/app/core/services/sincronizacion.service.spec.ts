import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { NetworkService } from './network.service';
import { OfflineStorageService } from './offline-storage.service';
import { SincronizacionService } from './sincronizacion.service';

describe('SincronizacionService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('conserva el favorito sin confirmación y lo retira de la cola al confirmar el mismo ID', async () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const registrarError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const estadoRed = new BehaviorSubject({ connected: false, connectionType: 'none' });
    const recibidoEn = '2026-12-05T12:00:00.000Z';
    const enviar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ confirmado: false }))
      .mockImplementationOnce(async (_url, opciones) => {
        const operacion = JSON.parse(String(opciones?.body)) as { id: string };
        return Response.json({ confirmado: true, id: operacion.id, recibidoEn });
      });
    vi.stubGlobal('fetch', enviar);

    TestBed.configureTestingModule({
      providers: [
        provideStorageDePrueba(),
        { provide: NetworkService, useValue: { estado$: estadoRed.asObservable() } },
      ],
    });

    const almacenamiento = TestBed.inject(OfflineStorageService);
    const sincronizacion = TestBed.inject(SincronizacionService);
    const favoritos = [{ titulo: 'El principito', autor: 'Antoine de Saint-Exupéry' }];
    await almacenamiento.guardarCambio('favoritos', 'agregar', favoritos);
    const operacion = await almacenamiento.obtenerOperacionPendiente();
    expect(operacion).not.toBeNull();

    sincronizacion.iniciar();
    await vi.advanceTimersByTimeAsync(0);
    expect(enviar).not.toHaveBeenCalled();

    estadoRed.next({ connected: true, connectionType: 'wifi' });
    await vi.advanceTimersByTimeAsync(0);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(registrarError).toHaveBeenCalledWith('Sincronización pendiente:', expect.any(Error));
    expect(await almacenamiento.obtenerOperacionPendiente()).toEqual(operacion);
    expect(await almacenamiento.obtenerFavoritos()).toEqual(favoritos);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls.map(([, opciones]) => JSON.parse(String(opciones?.body)))).toEqual([operacion, operacion]);
    expect(await almacenamiento.obtenerOperacionPendiente()).toBeNull();
    expect(await almacenamiento.obtenerFavoritos()).toEqual(favoritos);
  });
});
