import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { BibliotecaPersonalService } from './biblioteca-personal.service';
import { LibroService } from './libro.service';
import { NetworkService } from './network.service';
import { OfflineStorageService } from './offline-storage.service';
import { SincronizacionService } from './sincronizacion.service';
import { SesionService } from './sesion.service';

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

  it('retiene favorito, préstamo y ficha hasta la confirmación, incluso después de reabrir', async () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const red = new BehaviorSubject({ connected: false, connectionType: 'none' });
    const proveedorStorage = provideStorageDePrueba();
    const configurar = () =>
      TestBed.configureTestingModule({
        providers: [proveedorStorage, { provide: NetworkService, useValue: { estado$: red.asObservable() } }],
      });
    configurar();
    const catalogo = TestBed.inject(LibroService);
    const darwin = catalogo.obtenerLibros().find((libro) => libro.id === 'el-origen-de-las-especies');
    const emilio = catalogo.obtenerLibros().find((libro) => libro.id === 'emilio-o-de-la-educacion');
    if (!darwin || !emilio) throw new Error('Faltan los libros de prueba');
    const bibliotecaAntes = TestBed.inject(BibliotecaPersonalService);
    await bibliotecaAntes.agregarFavorito(darwin);
    await bibliotecaAntes.agregarFavorito(emilio);
    await bibliotecaAntes.registrarPrestamo(darwin);
    await bibliotecaAntes.guardarDescarga(darwin.id);
    await bibliotecaAntes.guardarDescarga(darwin.id);

    expect(bibliotecaAntes.estadoActual.solicitudes).toHaveLength(4);
    expect(bibliotecaAntes.esFavorito(darwin.id)).toBe(false);
    expect(bibliotecaAntes.tienePrestamoActivo(darwin.id)).toBe(false);
    expect(bibliotecaAntes.estaDescargado(darwin.id)).toBe(false);

    TestBed.resetTestingModule();
    configurar();
    const biblioteca = TestBed.inject(BibliotecaPersonalService);
    const sincronizacion = TestBed.inject(SincronizacionService);
    await biblioteca.inicializar();
    expect(biblioteca.estadoActual.solicitudes).toHaveLength(4);
    expect(biblioteca.esFavorito(darwin.id)).toBe(false);
    expect(biblioteca.tienePrestamoActivo(darwin.id)).toBe(false);
    expect(biblioteca.estaDescargado(darwin.id)).toBe(false);

    const enviar = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_url, opciones) => {
        const carga = JSON.parse(String(opciones?.body)) as { id: string };
        return Response.json({
          confirmado: true,
          id: carga.id,
          recibidoEn: '2026-12-05T12:00:00.000Z',
        });
      })
      .mockResolvedValueOnce(Response.json({ confirmado: false }));
    vi.stubGlobal('fetch', enviar);

    sincronizacion.iniciar();
    await vi.advanceTimersByTimeAsync(0);
    expect(enviar).not.toHaveBeenCalled();
    red.next({ connected: true, connectionType: 'wifi' });
    await vi.advanceTimersByTimeAsync(0);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(biblioteca.esFavorito(darwin.id)).toBe(false);
    expect(biblioteca.tienePrestamoActivo(darwin.id)).toBe(false);
    expect(biblioteca.estaDescargado(darwin.id)).toBe(false);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(enviar).toHaveBeenCalledTimes(5);
    const envios = enviar.mock.calls.map(([, opciones]) => JSON.parse(String(opciones?.body)));
    expect(envios[0]).toEqual(envios[1]);
    expect(envios[0]).not.toHaveProperty('solicitud');
    expect(envios[2].datos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ libroId: darwin.id }),
        expect.objectContaining({ libroId: emilio.id }),
      ]),
    );
    expect(biblioteca.estadoActual.solicitudes).toEqual([]);
    expect(biblioteca.esFavorito(darwin.id)).toBe(true);
    expect(biblioteca.esFavorito(emilio.id)).toBe(true);
    expect(biblioteca.tienePrestamoActivo(darwin.id)).toBe(true);
    expect(biblioteca.estaDescargado(darwin.id)).toBe(true);
  });

  it('sincroniza en datos móviles aunque antes haya una ficha pendiente', async () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const red = new BehaviorSubject({ connected: false, connectionType: 'none' });
    const recibida = '2026-12-15T02:00:00.000Z';
    const confirmarFavorito = vi.fn().mockRejectedValueOnce(new Error('Sin confirmación')).mockResolvedValueOnce(recibida);
    const fetchDoble = vi.fn();
    vi.stubGlobal('fetch', fetchDoble);
    TestBed.configureTestingModule({
      providers: [
        provideStorageDePrueba(),
        { provide: NetworkService, useValue: { estado$: red.asObservable() } },
        { provide: SesionService, useValue: { identificado: () => true, usuario: () => ({ id: 'lector-de-prueba' }), confirmarFavorito } },
      ],
    });

    const almacenamiento = TestBed.inject(OfflineStorageService);
    const servicio = TestBed.inject(SincronizacionService);
    const libro = { titulo: 'Miau', autor: 'Benito Pérez Galdós', libroId: 'miau' };
    await almacenamiento.guardarSolicitud('descargas', 'guardar', 'miau', libro);
    await almacenamiento.guardarSolicitud('favoritos', 'agregar', 'miau', libro);
    servicio.iniciar();
    await vi.advanceTimersByTimeAsync(0);
    expect(confirmarFavorito).not.toHaveBeenCalled();
    red.next({ connected: true, connectionType: 'cellular' });
    await vi.advanceTimersByTimeAsync(0);
    expect(confirmarFavorito).toHaveBeenCalledTimes(1);
    expect(await almacenamiento.obtenerOperacionPendiente('favoritos')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(10000);
    expect(confirmarFavorito).toHaveBeenCalledTimes(2);
    expect(confirmarFavorito.mock.calls[0]).toEqual(confirmarFavorito.mock.calls[1]);
    expect(await almacenamiento.obtenerOperacionPendiente('favoritos')).toBeNull();
    expect((await almacenamiento.obtenerOperacionPendiente())?.tipo).toBe('descargas');
    expect(await almacenamiento.obtenerFavoritos()).toEqual([libro]);
    expect(fetchDoble).not.toHaveBeenCalled();
  });

  it('no restaura un favorito quitado mientras se espera otra alta', async () => {
    TestBed.configureTestingModule({ providers: [provideStorageDePrueba()] });
    const storage = TestBed.inject(OfflineStorageService);
    const viejo = { libroId: 'viejo', titulo: 'Viejo', autor: 'Autor' };
    const nuevo = { libroId: 'nuevo', titulo: 'Nuevo', autor: 'Autor' };
    await storage.guardarFavoritos([viejo]);
    await storage.guardarSolicitud('favoritos', 'agregar', nuevo.libroId, nuevo);
    await storage.guardarCambio('favoritos', 'quitar', []);
    expect(await storage.obtenerFavoritos()).toEqual([]);
    const alta = await storage.obtenerOperacionPendiente();
    if (!alta) throw new Error('Falta la solicitud');
    await storage.confirmarOperacion(alta.id, '2026-12-05T12:00:00.000Z');
    expect(await storage.obtenerFavoritos()).toEqual([nuevo]);
    const baja = await storage.obtenerOperacionPendiente();
    expect(baja?.datos).toEqual([nuevo]);
  });
});
