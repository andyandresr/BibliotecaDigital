
import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';

export interface OfflineRecord {
  id: string;
  contenido: string;
  fecha: string;
}

@Injectable({
  providedIn: 'root',
})
export class OfflineStorageService {
  private readonly PENDING_KEY = 'bookshelf_pending_records';
  private readonly SYNCED_KEY = 'bookshelf_synced_records';

  private storageReady!: Promise<Storage>;

  constructor(private storage: Storage) {
    this.storageReady = this.initializeStorage();
  }

  private async initializeStorage(): Promise<Storage> {
    return await this.storage.create();
  }

  /**
   * Guarda un registro en la cola local de pendientes.
   */
  async guardarPendiente(contenido: string): Promise<OfflineRecord> {
    const storage = await this.storageReady;

    const registros: OfflineRecord[] =
      (await storage.get(this.PENDING_KEY)) || [];

    const nuevoRegistro: OfflineRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      contenido,
      fecha: new Date().toISOString(),
    };

    registros.push(nuevoRegistro);

    await storage.set(this.PENDING_KEY, registros);

    return nuevoRegistro;
  }

  /**
   * Consulta los registros que todavía están pendientes.
   */
  async obtenerPendientes(): Promise<OfflineRecord[]> {
    const storage = await this.storageReady;
    return (await storage.get(this.PENDING_KEY)) || [];
  }

  /**
   * Consulta los registros procesados por la sincronización local.
   */
  async obtenerSincronizados(): Promise<OfflineRecord[]> {
    const storage = await this.storageReady;
    return (await storage.get(this.SYNCED_KEY)) || [];
  }

  /**
   * Mueve los registros pendientes al historial local.
   * Esta operación demuestra el flujo offline, no una
   * sincronización con un servidor remoto.
   */
  async procesarPendientesLocalmente(): Promise<number> {
    const storage = await this.storageReady;

    const pendientes: OfflineRecord[] =
      (await storage.get(this.PENDING_KEY)) || [];

    if (pendientes.length === 0) {
      return 0;
    }

    const sincronizados: OfflineRecord[] =
      (await storage.get(this.SYNCED_KEY)) || [];

    await storage.set(this.SYNCED_KEY, [
      ...sincronizados,
      ...pendientes,
    ]);

    await storage.set(this.PENDING_KEY, []);

    return pendientes.length;
  }
}
