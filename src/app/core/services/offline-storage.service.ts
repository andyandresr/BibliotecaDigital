import { Injectable } from '@angular/core';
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

  constructor(private readonly storage: Storage) {}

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
    const registro = await storage.get(this.claves.sincronizacion) as RegistroSincronizacion | null;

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
    this.resumenSubject.next({
      pendientes: registro.pendientes.length,
      confirmadas: registro.confirmadas.length
    });
  }

  private async guardarRegistro(storage: Storage, registro: RegistroSincronizacion): Promise<void> {
    await storage.set(this.claves.sincronizacion, registro);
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

      await storage.set(clave, valor);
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

      const valor = await storage.get(clave);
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

      await storage.remove(clave);
    });
  }

  async guardarCambio<T extends TipoColeccion>(
    tipo: T,
    accion: AccionesColeccion[T],
    datos: RegistroSincronizable[]
  ): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      const copia = JSON.parse(JSON.stringify(datos)) as RegistroSincronizable[];
      const identificador = typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      const operacion: OperacionSincronizacion = {
        id: `op-${identificador}`,
        tipo,
        accion,
        fecha: new Date().toISOString(),
        datos: copia
      };

      await this.guardarRegistro(storage, {
        ...registro,
        colecciones: { ...registro.colecciones, [tipo]: copia },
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

  async obtenerOperacionPendiente(): Promise<OperacionSincronizacion | null> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      return registro.pendientes[0] ?? null;
    });
  }

  async confirmarOperacion(id: string, recibidoEn: string): Promise<void> {
    return this.ejecutarEnCola(async () => {
      const storage = await this.obtenerInstancia();
      const registro = await this.leerRegistro(storage);
      const operacion = registro.pendientes[0];

      if (!operacion || operacion.id !== id) {
        throw new Error('La confirmación no corresponde a la operación pendiente.');
      }

      await this.guardarRegistro(storage, {
        ...registro,
        pendientes: registro.pendientes.slice(1),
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
