
import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import {
  Network,
  ConnectionStatus
} from '@capacitor/network';
import { PluginListenerHandle } from '@capacitor/core';

@Injectable({
  providedIn: 'root',
})
export class NetworkService {

  private readonly estadoConexion =
    new BehaviorSubject<boolean>(false);

  readonly conectado$ = this.estadoConexion.asObservable();

  private listenerHandle?: PluginListenerHandle;

  constructor() {
    void this.inicializarConexion();
  }

  /**
   * Registra primero el listener y después consulta
   * el estado actual de la conexión.
   */
  private async inicializarConexion(): Promise<void> {
    try {
      this.listenerHandle = await Network.addListener(
        'networkStatusChange',
        (status: ConnectionStatus) => {
          this.actualizarEstado(status);
        }
      );

      const estado = await Network.getStatus();

      this.actualizarEstado(estado);

    } catch (error) {
      console.error('Error al detectar la conexión:', error);
      this.estadoConexion.next(false);
    }
  }

  private actualizarEstado(status: ConnectionStatus): void {
    this.estadoConexion.next(status.connected);
  }

  get conectado(): boolean {
    return this.estadoConexion.value;
  }
}
