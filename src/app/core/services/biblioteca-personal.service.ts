import { Injectable, type OnDestroy } from '@angular/core';
import { BehaviorSubject, type Subscription } from 'rxjs';
import type { Libro } from '../models/libro.model';
import type {
  EstadoBibliotecaPersonal,
  FavoritoGuardado,
  PrestamoGuardado
} from '../models/biblioteca-personal.model';
import { SesionService } from './sesion.service';
import { LibroService } from './libro.service';
import type { RegistroSincronizacion, TipoColeccion } from '../models/sincronizacion.model';
import { OfflineStorageService } from './offline-storage.service';

@Injectable({
  providedIn: 'root'
})
export class BibliotecaPersonalService implements OnDestroy {

  private readonly estadoSubject =
    new BehaviorSubject<EstadoBibliotecaPersonal>({
      favoritos: [],
      prestamos: [],
      descargas: [],
      solicitudes: [],
      cargando: false,
      cargado: false,
      error: ''
    });

  readonly estado$ = this.estadoSubject.asObservable();

  private inicializacion: Promise<void> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private secuenciaId = 0;
  private readonly registroSubscription: Subscription;

  constructor(
    private readonly offlineStorage: OfflineStorageService,
    private readonly libroService: LibroService,
    private readonly sesion: SesionService
  ) {
    this.registroSubscription = this.offlineStorage.registro$.subscribe(registro => {
      if (registro && this.estadoActual.cargado) this.publicar(this.vistaRegistro(registro));
    });
  }

  ngOnDestroy(): void {
    this.registroSubscription.unsubscribe();
  }

  get estadoActual(): EstadoBibliotecaPersonal {
    return this.estadoSubject.value;
  }

  inicializar(): Promise<void> {
    if (this.inicializacion) {
      return this.inicializacion;
    }

    if (this.estadoActual.cargado) {
      return Promise.resolve();
    }

    this.inicializacion = this.cargarDatos()
      .finally(() => {
        this.inicializacion = null;
      });

    return this.inicializacion;
  }

  recargar(): Promise<void> {
    return this.ejecutarEnCola(async () => {
      await this.cargarDatos();
    });
  }

  resolverLibroId(libro: {
    libroId?: string;
    titulo: string;
    autor: string;
  }): string | undefined {
    if (typeof libro.libroId === 'string' && libro.libroId.trim()) {
      return libro.libroId.trim();
    }

    if (this.normalizarTexto(libro.titulo) === 'sherlock holmes' && this.normalizarTexto(libro.autor) === 'arthur conan doyle') {
      return 'sherlock-holmes';
    }

    return this.libroService.obtenerLibros().find(item =>
      this.normalizarTexto(item.titulo) === this.normalizarTexto(libro.titulo) &&
      this.normalizarTexto(item.autor) === this.normalizarTexto(libro.autor)
    )?.id;
  }

  esFavorito(libroId: string): boolean {
    return this.estadoActual.favoritos.some(libro =>
      this.resolverLibroId(libro) === libroId
    );
  }

  esPrestamoActivo(prestamo: PrestamoGuardado): boolean {
    return prestamo.estado === 'Activo' || prestamo.estado === 'Por devolver';
  }

  tienePrestamoActivo(libroId: string): boolean {
    return this.estadoActual.prestamos.some(prestamo =>
      this.resolverLibroId(prestamo) === libroId &&
      this.esPrestamoActivo(prestamo)
    );
  }

  estaDescargado(libroId: string): boolean {
    return this.estadoActual.descargas.some(libro => libro.id === libroId);
  }

  obtenerCopia(libroId: string): Libro | undefined {
    const copia = this.estadoActual.descargas.find(libro => libro.id === libroId);
    return copia ? { ...copia } : undefined;
  }

  solicitudPendiente(tipo: TipoColeccion, libroId: string): boolean {
    return this.estadoActual.solicitudes.some(solicitud =>
      solicitud.tipo === tipo && solicitud.libroId === libroId
    );
  }

  agregarFavorito(libro: Libro): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const catalogo = this.exigirLibro(libro.id);
      if (this.esFavorito(catalogo.id) || this.solicitudPendiente('favoritos', catalogo.id)) return;

      const favorito: FavoritoGuardado = {
        libroId: catalogo.id,
        titulo: catalogo.titulo,
        autor: catalogo.autor,
        categoria: catalogo.categoria,
        zoom: 1
      };
      await this.persistir(
        () => this.offlineStorage.guardarSolicitud('favoritos', 'agregar', catalogo.id, favorito),
        'No se pudo poner el favorito en espera. Inténtalo de nuevo.'
      );
    });
  }

  quitarFavorito(favorito: FavoritoGuardado): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const clave = this.claveFavorito(favorito);
      await this.persistir(
        () => this.offlineStorage.guardarCambio('favoritos', 'quitar', (actuales: FavoritoGuardado[]) => {
          const restantes = actuales.filter(libro => this.claveFavorito(libro) !== clave);
          return restantes.length === actuales.length ? actuales : restantes;
        }, this.resolverLibroId(favorito)),
        'No se pudo quitar el favorito. Inténtalo de nuevo.'
      );
    });
  }

  guardarDescarga(libroId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const libro = this.exigirLibro(libroId);
      if (this.estaDescargado(libroId) || this.solicitudPendiente('descargas', libroId)) return;

      await this.persistir(
        () => this.offlineStorage.guardarSolicitud('descargas', 'guardar', libroId, libro),
        'No se pudo poner la ficha en espera. Inténtalo de nuevo.'
      );
    });
  }

  quitarDescarga(libroId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      await this.persistir(
        () => this.offlineStorage.guardarCambio('descargas', 'quitar', (actuales: Libro[]) => {
          const restantes = actuales.filter(libro => libro.id !== libroId);
          return restantes.length === actuales.length ? actuales : restantes;
        }),
        'No se pudo quitar la descarga. Inténtalo de nuevo.'
      );
    });
  }

  registrarPrestamo(libro: Libro): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const catalogo = this.exigirLibro(libro.id);

      if (catalogo.disponible !== true) {
        throw new Error('Este libro no está disponible para préstamo.');
      }

      if (this.solicitudPendiente('prestamos', catalogo.id)) return;
      if (this.tienePrestamoActivo(catalogo.id)) {
        throw new Error('Ya tienes un préstamo activo de este libro.');
      }

      const ahora = new Date();
      const prestamo: PrestamoGuardado = {
        id: this.crearIdPrestamo(),
        libroId: catalogo.id,
        titulo: catalogo.titulo,
        autor: catalogo.autor,
        fecha: ahora.toLocaleDateString('es-DO', {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }),
        estado: 'Activo',
        fechaRegistro: ahora.toISOString()
      };

      await this.persistir(
        () => this.offlineStorage.guardarSolicitud('prestamos', 'registrar', catalogo.id, prestamo),
        'No se pudo poner el préstamo en espera. Inténtalo de nuevo.'
      );
    });
  }

  devolverPrestamo(prestamoId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      await this.persistir(
        () => this.offlineStorage.guardarCambio('prestamos', 'devolver', (actuales: PrestamoGuardado[]) => {
          const prestamos = this.leerPrestamos(actuales);
          const actual = prestamos.find(prestamo => prestamo.id === prestamoId);
          if (!actual) throw new Error('No se encontró el préstamo. Actualiza la lista.');
          if (!this.esPrestamoActivo(actual)) return actuales;
          return prestamos.map(prestamo => prestamo.id === prestamoId
            ? { ...prestamo, estado: 'Devuelto', fechaDevolucion: new Date().toISOString() }
            : prestamo
          );
        }, prestamoId),
        'No se pudo registrar la devolución. Inténtalo de nuevo.'
      );
    });
  }

  private ejecutarEnCola(accion: () => Promise<void>): Promise<void> {
    const resultado = this.cola.then(async () => {
      await this.inicializar();
      await accion();
    });

    this.cola = resultado.then(() => undefined, () => undefined);
    return resultado;
  }

  private async cargarDatos(): Promise<void> {
    this.publicar({ cargando: true, error: '' });

    try {
      await this.offlineStorage.inicializarSincronizacion();
      const [favoritosGuardados, prestamosGuardados, descargasGuardadas] =
        await Promise.all([
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.favoritos),
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.prestamos),
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.libros)
        ]);

      const favoritos = this.leerFavoritos(favoritosGuardados ?? (this.sesion.identificado() ? [] : null));
      const prestamos = this.leerPrestamos(prestamosGuardados ?? (this.sesion.identificado() ? [] : null));
      const descargas = this.leerDescargas(descargasGuardadas);

      if (favoritosGuardados === null) {
        await this.offlineStorage.guardarFavoritos(favoritos);
      }

      if (prestamosGuardados === null) {
        await this.offlineStorage.guardarPrestamosOffline(prestamos);
      }

      const registro = this.offlineStorage.registroActual;
      this.publicar({
        favoritos,
        prestamos,
        descargas,
        ...(registro ? this.vistaRegistro(registro) : {}),
        cargando: false,
        cargado: true,
        error: ''
      });
    } catch (error) {
      console.error('Error al cargar la biblioteca personal:', error);
      const mensaje =
        'No se pudieron cargar tus datos guardados. Inténtalo de nuevo.';
      this.publicar({ cargando: false, cargado: false, error: mensaje });
      throw new Error(mensaje);
    }
  }

  private vistaRegistro(registro: RegistroSincronizacion): Partial<EstadoBibliotecaPersonal> {
    const { favoritos, prestamos, descargas } = registro.colecciones;
    return {
      ...(Array.isArray(favoritos) ? { favoritos: this.leerFavoritos(favoritos) } : {}),
      ...(Array.isArray(prestamos) ? { prestamos: this.leerPrestamos(prestamos) } : {}),
      ...(Array.isArray(descargas) ? { descargas: this.leerDescargas(descargas) } : {}),
      solicitudes: registro.pendientes.flatMap(({ tipo, solicitud }) =>
        solicitud ? [{ tipo, libroId: solicitud.libroId }] : []
      )
    };
  }

  private leerFavoritos(valor: unknown): FavoritoGuardado[] {
    if (valor === null) {
      return [
        { titulo: 'El príncipe feliz', autor: 'Oscar Wilde', categoria: 'Literatura' },
        { titulo: 'Orgullo y prejuicio', autor: 'Jane Austen', categoria: 'Romance' },
        { titulo: 'El retrato de Dorian Gray', autor: 'Oscar Wilde', categoria: 'Clásicos' }
      ].map(libro => ({
        ...libro,
        libroId: this.resolverLibroId(libro),
        zoom: 1
      }));
    }

    if (!Array.isArray(valor) || !valor.every(libro =>
      this.esObjeto(libro) &&
      typeof libro['titulo'] === 'string' &&
      typeof libro['autor'] === 'string' &&
      typeof libro['categoria'] === 'string'
    )) {
      throw new Error('Formato de favoritos no reconocido.');
    }

    return valor.map((dato: FavoritoGuardado) => ({
      ...dato,
      libroId: this.resolverLibroId(dato),
      zoom: 1
    }));
  }

  private leerPrestamos(valor: unknown): PrestamoGuardado[] {
    const datos = valor === null ? [
      {
        titulo: 'El príncipe feliz',
        autor: 'Oscar Wilde',
        fecha: '20 de noviembre de 2026',
        estado: 'Activo'
      },
      {
        titulo: 'Orgullo y prejuicio',
        autor: 'Jane Austen',
        fecha: '25 de noviembre de 2026',
        estado: 'Activo'
      },
      {
        titulo: 'Sherlock Holmes: El sabueso de los Baskerville',
        autor: 'Arthur Conan Doyle',
        fecha: '15 de noviembre de 2026',
        estado: 'Por devolver'
      }
    ] : valor;

    if (!Array.isArray(datos) || !datos.every(prestamo =>
      this.esObjeto(prestamo) &&
      typeof prestamo['titulo'] === 'string' &&
      typeof prestamo['autor'] === 'string' &&
      typeof prestamo['fecha'] === 'string' &&
      typeof prestamo['estado'] === 'string'
    )) {
      throw new Error('Formato de préstamos no reconocido.');
    }

    const identificadores = new Set<string>();

    return datos.map((dato: Omit<PrestamoGuardado, 'id'> & { id?: string }, indice) => {
      let id = typeof dato.id === 'string' && dato.id.trim()
        ? dato.id
        : `prestamo-legado-${indice + 1}`;

      while (identificadores.has(id)) {
        id += '-legado';
      }

      identificadores.add(id);

      return {
        ...dato,
        id,
        libroId: this.resolverLibroId(dato)
      };
    });
  }

  private leerDescargas(valor: unknown): Libro[] {
    if (valor === null) {
      return [];
    }

    if (!Array.isArray(valor) || !valor.every(libro =>
      this.esObjeto(libro) &&
      typeof libro['id'] === 'string' &&
      typeof libro['titulo'] === 'string' &&
      typeof libro['autor'] === 'string' &&
      typeof libro['categoria'] === 'string'
    )) {
      throw new Error('Formato de descargas no reconocido.');
    }

    return valor.map(libro => ({ ...libro })) as Libro[];
  }

  private exigirLibro(libroId: string): Libro {
    const libro = this.libroService.obtenerLibroPorId(libroId);

    if (!libro) {
      throw new Error('Este libro ya no está disponible en el catálogo.');
    }

    return libro;
  }

  private claveFavorito(libro: FavoritoGuardado): string {
    const libroId = this.resolverLibroId(libro);
    return libroId ? `id:${libroId}` : JSON.stringify([
      this.normalizarTexto(libro.titulo),
      this.normalizarTexto(libro.autor)
    ]);
  }

  private normalizarTexto(valor: string): string {
    return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  }

  private esObjeto(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
  }

  private crearIdPrestamo(): string {
    this.secuenciaId += 1;
    const identificador = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${this.secuenciaId}-${Math.random().toString(36).slice(2)}`;

    return `prestamo-${identificador}`;
  }

  private async persistir(accion: () => Promise<void>, mensaje: string): Promise<void> {
    try {
      await accion();
    } catch (error) {
      console.error(mensaje, error);
      throw new Error(mensaje);
    }
  }

  private publicar(cambios: Partial<EstadoBibliotecaPersonal>): void {
    this.estadoSubject.next({ ...this.estadoActual, ...cambios });
  }
}
