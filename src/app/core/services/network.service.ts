
import { Injectable } from '@angular/core';
import { Network, type NetworkStatus } from '@capacitor/network';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class NetworkService {

  private estadoInicial: NetworkStatus = {
    connected: false,
    connectionType: 'unknown'
  };

  private estadoSubject = new BehaviorSubject<NetworkStatus>(
    this.estadoInicial
  );

  readonly estado$ = this.estadoSubject.asObservable();

  readonly conectado$ = new BehaviorSubject<boolean>(false);

  private inicializado = false;

  constructor() {}

  /**
   * Inicializa la detección de conectividad.
   * Escucha los cambios de red y obtiene el estado actual.
   */
  async inicializarConexion(): Promise<void> {

    if (this.inicializado) {
      return;
    }

    this.inicializado = true;

    try {
      await Network.addListener(
        'networkStatusChange',
        (estado: NetworkStatus) => {
          this.actualizarEstado(estado);
        }
      );

      const estadoActual = await Network.getStatus();

      this.actualizarEstado(estadoActual);

    } catch (error) {
      console.error(
        'Error al inicializar la conectividad:',
        error
      );

      this.actualizarEstado({
        connected: navigator.onLine,
        connectionType: 'unknown'
      });
    }
  }

  /**
   * Actualiza el estado observable de la conexión.
   */
  private actualizarEstado(estado: NetworkStatus): void {

    this.estadoSubject.next(estado);
    this.conectado$.next(estado.connected);

  }

  /**
   * Consulta manualmente el estado actual de la red.
   */
  async verificarConexion(): Promise<boolean> {

    try {
      const estado = await Network.getStatus();

      this.actualizarEstado(estado);

      return estado.connected;

    } catch (error) {
      console.error(
        'Error al verificar la conexión:',
        error
      );

      return navigator.onLine;
    }
  }

  /**
   * Devuelve el último estado conocido.
   */
  get conectado(): boolean {
    return this.estadoSubject.value.connected;
  }

  get tipoConexion(): string {
    return this.estadoSubject.value.connectionType;
  }
}
