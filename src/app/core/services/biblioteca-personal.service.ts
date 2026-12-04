import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import type { Libro } from '../models/libro.model';
import type {
  EstadoBibliotecaPersonal,
  FavoritoGuardado,
  PrestamoGuardado
} from '../models/biblioteca-personal.model';
import { LibroService } from './libro.service';
import { NetworkService } from './network.service';
import { OfflineStorageService } from './offline-storage.service';

@Injectable({
  providedIn: 'root'
})
export class BibliotecaPersonalService {

  private readonly estadoSubject =
    new BehaviorSubject<EstadoBibliotecaPersonal>({
      favoritos: [],
      prestamos: [],
      descargas: [],
      cargando: false,
      cargado: false,
      error: ''
    });

  readonly estado$ = this.estadoSubject.asObservable();

  private inicializacion: Promise<void> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private secuenciaId = 0;

  constructor(
    private readonly offlineStorage: OfflineStorageService,
    private readonly libroService: LibroService,
    private readonly networkService: NetworkService
  ) {}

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

  agregarFavorito(libro: Libro): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const catalogo = this.exigirLibro(libro.id);

      if (this.esFavorito(catalogo.id)) {
        return;
      }

      const favoritos: FavoritoGuardado[] = [
        ...this.estadoActual.favoritos,
        {
          libroId: catalogo.id,
          titulo: catalogo.titulo,
          autor: catalogo.autor,
          categoria: catalogo.categoria,
          zoom: 1
        }
      ];

      await this.persistir(
        () => this.offlineStorage.guardarCambio('favoritos', 'agregar', favoritos),
        'No se pudo añadir el favorito. Inténtalo de nuevo.'
      );

      this.publicar({ favoritos });
    });
  }

  quitarFavorito(favorito: FavoritoGuardado): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const clave = this.claveFavorito(favorito);
      const favoritos = this.estadoActual.favoritos.filter(libro =>
        this.claveFavorito(libro) !== clave
      );

      if (favoritos.length === this.estadoActual.favoritos.length) {
        return;
      }

      await this.persistir(
        () => this.offlineStorage.guardarCambio('favoritos', 'quitar', favoritos),
        'No se pudo quitar el favorito. Inténtalo de nuevo.'
      );

      this.publicar({ favoritos });
    });
  }

  guardarDescarga(libroId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const libro = this.exigirLibro(libroId);
      const conectado = await this.networkService.verificarConexion();

      if (!conectado) {
        throw new Error('Necesitas conexión para guardar esta ficha.');
      }

      const descargas = [
        ...this.estadoActual.descargas.filter(item => item.id !== libroId),
        { ...libro }
      ];

      await this.persistir(
        () => this.offlineStorage.guardarCambio('descargas', 'guardar', descargas),
        'No se pudo guardar la ficha sin conexión. Inténtalo de nuevo.'
      );

      this.publicar({ descargas });
    });
  }

  quitarDescarga(libroId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const descargas = this.estadoActual.descargas.filter(libro =>
        libro.id !== libroId
      );

      if (descargas.length === this.estadoActual.descargas.length) {
        return;
      }

      await this.persistir(
        () => this.offlineStorage.guardarCambio('descargas', 'quitar', descargas),
        'No se pudo quitar la descarga. Inténtalo de nuevo.'
      );

      this.publicar({ descargas });
    });
  }

  registrarPrestamo(libro: Libro): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const catalogo = this.exigirLibro(libro.id);

      if (catalogo.disponible !== true) {
        throw new Error('Este libro no está disponible para préstamo.');
      }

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

      const prestamos = [...this.estadoActual.prestamos, prestamo];

      await this.persistir(
        () => this.offlineStorage.guardarCambio('prestamos', 'registrar', prestamos),
        'No se pudo registrar el préstamo. Inténtalo de nuevo.'
      );

      this.publicar({ prestamos });
    });
  }

  devolverPrestamo(prestamoId: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const actual = this.estadoActual.prestamos.find(prestamo =>
        prestamo.id === prestamoId
      );

      if (!actual) {
        throw new Error('No se encontró el préstamo. Actualiza la lista.');
      }

      if (!this.esPrestamoActivo(actual)) {
        return;
      }

      const prestamos = this.estadoActual.prestamos.map(prestamo =>
        prestamo.id === prestamoId
          ? {
              ...prestamo,
              estado: 'Devuelto',
              fechaDevolucion: new Date().toISOString()
            }
          : prestamo
      );

      await this.persistir(
        () => this.offlineStorage.guardarCambio('prestamos', 'devolver', prestamos),
        'No se pudo registrar la devolución. Inténtalo de nuevo.'
      );

      this.publicar({ prestamos });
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
      const [favoritosGuardados, prestamosGuardados, descargasGuardadas] =
        await Promise.all([
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.favoritos),
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.prestamos),
          this.offlineStorage.obtenerDato<unknown>(this.offlineStorage.claves.libros)
        ]);

      const favoritos = this.leerFavoritos(favoritosGuardados);
      const prestamos = this.leerPrestamos(prestamosGuardados);
      const descargas = this.leerDescargas(descargasGuardadas);

      if (favoritosGuardados === null) {
        await this.offlineStorage.guardarFavoritos(favoritos);
      }

      if (prestamosGuardados === null) {
        await this.offlineStorage.guardarPrestamosOffline(prestamos);
      }

      this.publicar({
        favoritos,
        prestamos,
        descargas,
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

  private leerFavoritos(valor: unknown): FavoritoGuardado[] {
    if (valor === null) {
      return [
        { titulo: 'El principito', autor: 'Antoine de Saint-Exupéry', categoria: 'Literatura' },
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
        titulo: 'El principito',
        autor: 'Antoine de Saint-Exupéry',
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
        titulo: 'Sherlock Holmes',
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
