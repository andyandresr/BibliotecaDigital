import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LibrosDirectosService } from '../../core/services/libros-directos.service';
import type { LibroLocal, OfertaLibro } from '../../core/services/libros-directos.service';
import { CompartirPage } from './compartir.page';

const libro: LibroLocal = { id: 'a', nombre: 'Lectura.pdf', bytes: 4096, tipo: 'application/pdf' };

describe('CompartirPage', () => {
  let page: CompartirPage;
  let atenderOferta: (oferta: OfertaLibro) => void;
  let confirmarRecepcion: (libro: LibroLocal) => void;
  const enviados: { id: string; dispositivo: string }[] = [];
  const decisiones: boolean[] = [];
  let busquedas: number;
  let cancelaciones: number;

  beforeEach(() => {
    enviados.length = 0;
    decisiones.length = 0;
    busquedas = 0;
    cancelaciones = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LibrosDirectosService,
          useValue: {
            disponible: true,
            preparar: async () => undefined,
            cancelar: async () => { cancelaciones++; },
            importar: async () => libro,
            listar: async () => [libro],
            buscar: async () => { busquedas++; return [{ id: 'android', nombre: 'Otro Android' }]; },
            enviar: async (id: string, dispositivo: string) => { enviados.push({ id, dispositivo }); },
            escuchar: async (f: (oferta: OfertaLibro) => void) => {
              atenderOferta = f;
              return { remove: async () => undefined };
            },
            recibir: () => new Promise<LibroLocal>(resolve => { confirmarRecepcion = resolve; }),
            responder: async (_id: string, aceptar: boolean) => { decisiones.push(aceptar); },
          },
        },
      ],
    });
    page = TestBed.createComponent(CompartirPage).componentInstance;
  });

  it('importa un PDF solo a la biblioteca, sin iniciar un envío', async () => {
    await page.importar();
    expect(page.biblioteca()).toEqual([libro]);
    expect(page.elegido()).toBeNull();
    expect(page.eligiendoExportacion()).toBe(false);
    expect(busquedas).toBe(0);
    expect(enviados).toEqual([]);
  });

  it('exporta solo después de elegir el libro y el equipo', async () => {
    await page.ionViewWillEnter();
    page.iniciarExportacion();
    expect(page.eligiendoExportacion()).toBe(true);
    expect(busquedas).toBe(0);
    await page.seleccionarParaExportar(libro);
    expect(page.elegido()).toEqual(libro);
    expect(busquedas).toBe(1);
    expect(enviados).toEqual([]);
    const equipo = page.equipos()[0];
    if (!equipo) throw new Error('No se encontró el equipo esperado.');
    await page.enviar(equipo);
    expect(enviados).toEqual([{ id: libro.id, dispositivo: equipo.id }]);
    expect(page.mensaje()).toContain('confirmó que lo guardó');
  });

  it('cierra la selección de exportación sin iniciar la búsqueda', async () => {
    page.iniciarExportacion();
    expect(page.exportacionAbierta()).toBe(true);
    await page.cancelar();
    expect(page.exportacionAbierta()).toBe(false);
    expect(busquedas).toBe(0);
    expect(cancelaciones).toBe(0);
  });

  it('detiene la búsqueda y descarta los resultados tardíos', async () => {
    const servicio = TestBed.inject(LibrosDirectosService);
    let devolverEquipo: (equipos: Awaited<ReturnType<LibrosDirectosService['buscar']>>) => void = () => undefined;
    servicio.buscar = () => new Promise(resolve => { devolverEquipo = resolve; });
    page.iniciarExportacion();
    const intento = page.seleccionarParaExportar(libro);
    await Promise.resolve();
    expect(page.activa()).toBe('buscar');
    await page.cancelar();
    devolverEquipo([{ id: 'tardio', nombre: 'Android tardío' }]);
    await intento;
    expect(cancelaciones).toBe(1);
    expect(page.activa()).toBeNull();
    expect(page.exportacionAbierta()).toBe(false);
    expect(page.equipos()).toEqual([]);
    expect(page.mensaje()).toBe('Búsqueda cancelada.');
  });

  it('presenta el nombre y tamaño y espera la decisión del receptor', async () => {
    const espera = page.recibir();
    expect(page.mensaje()).toBe('Esperando conexión');
    await Promise.resolve();
    await Promise.resolve();
    atenderOferta({ sesion: 's', nombre: libro.nombre, bytes: libro.bytes });
    expect(page.oferta()?.nombre).toBe(libro.nombre);
    expect(decisiones).toEqual([]);
    await page.responder(true);
    confirmarRecepcion(libro);
    await espera;
    expect(decisiones).toEqual([true]);
    expect(page.biblioteca()).toEqual([libro]);
    expect(page.mensaje()).toContain('recibido y guardado');
  });

  it('muestra bytes y kilobytes sin inventar una conexión', () => {
    expect(page.formato(200)).toBe('200 B');
    expect(page.formato(4096)).toBe('4 KB');
    expect(page.activa()).toBeNull();
  });
});
