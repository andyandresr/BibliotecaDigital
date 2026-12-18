import { Injectable } from '@angular/core';
import { SesionService } from './sesion.service';
import { Storage } from '@ionic/storage-angular';
import { BehaviorSubject } from 'rxjs';
import type { Libro } from '../models/libro.model';
import type {
  AccionesColeccion,
  OperacionSincronizacion,
  RegistroSincronizable,
  RegistroSincronizacion,
  ResumenSincronizacion,
  TipoColeccion
} from '../models/sincronizacion.model';

@Injectable({
  providedIn: 'root'
})
export class OfflineStorageService {
  readonly claves = {
    libros: 'bookshelf_offline_books',
    favoritos: 'bookshelf_favorites',
    prestamos: 'bookshelf_offline_loans',
    pendientes: 'bookshelf_pending_records',
    procesados: 'bookshelf_synced_records',
    sincronizacion: 'bookshelf_sync_v1'
  } as const;

  private instanciaStorage: Storage | null = null;
  private inicializacion: Promise<Storage> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private readonly resumenSubject = new BehaviorSubject<ResumenSincronizacion>({
    pendientes: 0,
    confirmadas: 0
  });
  readonly resumenSincronizacion$ = this.resumenSubject.asObservable();
  private readonly registroSubject = new BehaviorSubject<RegistroSincronizacion | null>(null);
  readonly registro$ = this.registroSubject.asObservable();

  get registroActual(): RegistroSincronizacion | null {
    return this.registroSubject.value;
  }

  constructor(private readonly storage: Storage, private readonly sesion: SesionService) {}

  private claveLocal(clave: string): string {
    const usuario = this.sesion.usuario()?.id;
    return usuario ? `bookshelf_lector:${usuario}:${clave}` : clave;
  }

  private async obtenerInstancia(): Promise<Storage> {
    if (this.instanciaStorage) {
      return this.instanciaStorage;
    }

    if (!this.inicializacion) {
      this.inicializacion = this.storage.create()
        .then(instancia => {
          this.instanciaStorage = instancia;
          return instancia;
        })
        .catch(error => {
          this.inicializacion = null;
          throw error;
        });
    }

    return this.inicializacion;
  }

  private ejecutarEnCola<T>(accion: () => Promise<T>): Promise<T> {
    const resultado = this.cola.then(accion);
    this.cola = resultado.then(() => undefined, () => undefined);
    return resultado;
  }

  private tipoColeccion(clave: string): TipoColeccion | null {
    if (clave === this.claves.favoritos) return 'favoritos';
    if (clave === this.claves.prestamos) return 'prestamos';
    if (clave === this.claves.libros) return 'descargas';
    return null;
  }

  private async leerRegistro(storage: Storage): Promise<RegistroSincronizacion> {
    const registro = await storage.get(this.claveLocal(this.claves.sincronizacion)) as RegistroSincronizacion | null;

    if (registro === null || registro === undefined) {
      return { version: 1, colecciones: {}, pendientes: [], confirmadas: [] };
    }

    if (registro.version !== 1 || !registro.colecciones ||
        typeof registro.colecciones !== 'object' || Array.isArray(registro.colecciones) ||
        !Array.isArray(registro.pendientes) || !Array.isArray(registro.confirmadas)) {
      throw new Error('Registro de sincronización no reconocido. No se sobrescribirán los datos.');
    }

    return registro;
  }

  private publicarResumen(registro: RegistroSincronizacion): void {
    this.registroSubject.next(registro);
    this.resumenSubject.next({
      pendientes: registro.pendientes.length,
      confirmadas: registro.confirmadas.length
    });
  }

  private async guardarRegistro(storage: Storage, registro: RegistroSincronizacion): Promise<void> {
    await storage.set(this.claveLocal(this.claves.sincronizacion), registro);
    this.publicarResumen(registro);
  }

  async guardarDato<T>(clave: string, valor: T): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const tipo = this.tipoColeccion(clave);

      if (tipo) {
        const registro = await this.leerRegistro(storage);
        if (Object.prototype.hasOwnProperty.call(registro.colecciones, tipo)) {
          if (!Array.isArray(valor) && valor !== null) {
            throw new Error('La colección debe ser una lista.');
          }
          await this.guardarRegistro(storage, {
            ...registro,
            colecciones: { ...registro.colecciones, [tipo]: valor }
          });
          return;
        }
      }

      await storage.set(this.claveLocal(clave), valor);
    });
  }

  async obtenerDato<T>(clave: string): Promise<T | null> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const tipo = this.tipoColeccion(clave);

      if (tipo) {
        const registro = await this.leerRegistro(storage);
        if (Object.prototype.hasOwnProperty.call(registro.colecciones, tipo)) {
          return registro.colecciones[tipo] as T | null;
        }
      }

      const valor = await storage.get(this.claveLocal(clave));
      return valor === null || valor === undefined ? null : valor as T;
    });
  }

  async eliminarDato(clave: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const tipo = this.tipoColeccion(clave);

      if (tipo) {
        const registro = await this.leerRegistro(storage);
        if (Object.prototype.hasOwnProperty.call(registro.colecciones, tipo)) {
          await this.guardarRegistro(storage, {
            ...registro,
            colecciones: { ...registro.colecciones, [tipo]: null }
          });
          return;
        }
      }

      await storage.remove(this.claveLocal(clave));
    });
  }

  private claveColeccion(tipo: TipoColeccion): string {
    if (tipo === 'favoritos') return this.claves.favoritos;
    if (tipo === 'prestamos') return this.claves.prestamos;
    return this.claves.libros;
  }

  private async leerColeccion(
    storage: Storage, registro: RegistroSincronizacion, tipo: TipoColeccion
  ): Promise<RegistroSincronizable[]> {
    if (Object.prototype.hasOwnProperty.call(registro.colecciones, tipo)) {
      return registro.colecciones[tipo] ?? [];
    }
    const anterior: unknown = await storage.get(this.claveLocal(this.claveColeccion(tipo)));
    if (anterior == null) return [];
    if (!Array.isArray(anterior)) throw new Error('La colección local no tiene un formato válido.');
    return anterior as RegistroSincronizable[];
  }

  private crearOperacion(
    tipo: TipoColeccion, accion: AccionesColeccion[TipoColeccion], datos: RegistroSincronizable[]
  ): OperacionSincronizacion {
    const identificador = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    return {
      id: `op-${identificador}`,
      tipo,
      accion,
      fecha: new Date().toISOString(),
      datos
    };
  }

  async guardarCambio<T extends TipoColeccion, D extends RegistroSincronizable>(
    tipo: T,
    accion: AccionesColeccion[T],
    datos: D[] | ((actuales: D[]) => D[]),
    libroIdObjetivo?: string
  ): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      const actuales = typeof datos === 'function'
        ? await this.leerColeccion(storage, registro, tipo) as D[]
        : [];
      const nuevos = typeof datos === 'function' ? datos(actuales) : datos;
      if (nuevos === actuales) return;
      const proyeccion = [
        ...nuevos,
        ...registro.pendientes.flatMap(op =>
          op.tipo === tipo && op.solicitud ? [op.solicitud.dato] : []
        )
      ];
      const operacion = this.crearOperacion(tipo, accion, proyeccion);
      if (libroIdObjetivo) operacion.libroIdObjetivo = libroIdObjetivo;

      await this.guardarRegistro(storage, {
        ...registro,
        colecciones: { ...registro.colecciones, [tipo]: nuevos },
        pendientes: [...registro.pendientes, operacion]
      });
    });
  }

  async guardarSolicitud<T extends TipoColeccion, D extends RegistroSincronizable>(
    tipo: T,
    accion: AccionesColeccion[T],
    libroId: string,
    dato: D
  ): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      if (registro.pendientes.some(op => op.tipo === tipo && op.solicitud?.libroId === libroId)) {
        return;
      }

      const actuales = await this.leerColeccion(storage, registro, tipo);
      if (actuales.some(item => {
        const registro = item as RegistroSincronizable & { id?: string; libroId?: string; estado?: string };
        if (tipo === 'descargas') return registro.id === libroId;
        if (tipo === 'prestamos') {
          return registro.libroId === libroId &&
            (registro.estado === 'Activo' || registro.estado === 'Por devolver');
        }
        return registro.libroId === libroId;
      })) return;

      // Cada envío conserva la foto exacta de la colección para reintentar con el mismo ID.
      const proyeccion = [
        ...actuales,
        ...registro.pendientes.flatMap(op =>
          op.tipo === tipo && op.solicitud ? [op.solicitud.dato] : []
        ),
        dato
      ];
      const operacion = this.crearOperacion(tipo, accion, proyeccion);
      operacion.solicitud = { libroId, dato };
      await this.guardarRegistro(storage, {
        ...registro,
        pendientes: [...registro.pendientes, operacion]
      });
    });
  }

  async inicializarSincronizacion(): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      this.publicarResumen(await this.leerRegistro(storage));
    });
  }

  async obtenerOperacionPendiente(tipo?: TipoColeccion | TipoColeccion[]): Promise<OperacionSincronizacion | null> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      return (tipo ? registro.pendientes.find(op => Array.isArray(tipo) ? tipo.includes(op.tipo) : op.tipo === tipo) : registro.pendientes[0]) ?? null;
    });
  }

  async confirmarOperacion(id: string, recibidoEn: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      const operacion = registro.pendientes.find(op => op.id === id);

      if (!operacion || operacion.id !== id) {
        throw new Error('La confirmación no corresponde a la operación pendiente.');
      }

      const colecciones = operacion.solicitud
        ? {
            ...registro.colecciones,
            [operacion.tipo]: [
              ...await this.leerColeccion(storage, registro, operacion.tipo),
              operacion.solicitud.dato
            ]
          }
        : registro.colecciones;
      await this.guardarRegistro(storage, {
        ...registro,
        colecciones,
        pendientes: registro.pendientes.filter(op => op.id !== id),
        confirmadas: [...registro.confirmadas, {
          id: operacion.id,
          tipo: operacion.tipo,
          accion: operacion.accion,
          fecha: operacion.fecha,
          recibidoEn
        }]
      });
    });
  }

  async guardarLibrosOffline(libros: Libro[]): Promise<void> {
    await this.guardarDato(this.claves.libros, libros);
  }

  async obtenerLibrosOffline(): Promise<Libro[]> {
    return await this.obtenerDato<Libro[]>(this.claves.libros) ?? [];
  }

  async guardarFavoritos<T>(favoritos: T[]): Promise<void> {
    await this.guardarDato(this.claves.favoritos, favoritos);
  }

  async obtenerFavoritos<T>(): Promise<T[]> {
    return await this.obtenerDato<T[]>(this.claves.favoritos) ?? [];
  }

  async guardarPrestamosOffline<T>(prestamos: T[]): Promise<void> {
    await this.guardarDato(this.claves.prestamos, prestamos);
  }

  async obtenerPrestamosOffline<T>(): Promise<T[]> {
    return await this.obtenerDato<T[]>(this.claves.prestamos) ?? [];
  }

  async guardarRegistrosPendientes<T>(registros: T[]): Promise<void> {
    await this.guardarDato(this.claves.pendientes, registros);
  }

  async obtenerRegistrosPendientes<T>(): Promise<T[]> {
    return await this.obtenerDato<T[]>(this.claves.pendientes) ?? [];
  }

  async guardarRegistrosProcesados<T>(registros: T[]): Promise<void> {
    await this.guardarDato(this.claves.procesados, registros);
  }

  async obtenerRegistrosProcesados<T>(): Promise<T[]> {
    return await this.obtenerDato<T[]>(this.claves.procesados) ?? [];
  }
}
