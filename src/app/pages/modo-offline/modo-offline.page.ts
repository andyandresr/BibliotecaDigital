
import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';

import {
  IonContent,
  IonCard,
  IonCardContent,
  IonButton,
  IonIcon
} from '@ionic/angular';

import { addIcons } from 'ionicons';

import {
  cloudOfflineOutline,
  cloudDoneOutline,
  saveOutline
} from 'ionicons/icons';

import { Subscription } from 'rxjs';

import { NetworkService } from '../../core/services/network.service';

import {
  OfflineStorageService,
  OfflineRecord
} from '../../core/services/offline-storage.service';

@Component({
  selector: 'app-modo-offline',
  templateUrl: './modo-offline.page.html',
  styleUrls: ['./modo-offline.page.scss'],
  imports: [
    CommonModule,
    IonContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon
  ]
})
export class ModoOfflinePage implements OnDestroy {

  conectado$ = this.networkService.conectado$;

  contenido = '';

  pendientes: OfflineRecord[] = [];

  sincronizados: OfflineRecord[] = [];

  mensaje = '';

  guardando = false;

  procesando = false;

  private ultimaConexion: boolean | null = null;

  private suscripcionConexion?: Subscription;

  constructor(
    private networkService: NetworkService,
    private offlineStorage: OfflineStorageService
  ) {

    addIcons({
      cloudOfflineOutline,
      cloudDoneOutline,
      saveOutline
    });

    // Escucha los cambios de conectividad en tiempo real.
    this.suscripcionConexion =
      this.networkService.conectado$.subscribe(conectado => {
        void this.gestionarConexion(conectado);
      });
  }

  /**
   * Actualiza el contenido escrito por el usuario.
   */
  actualizarContenido(event: Event): void {

    const elemento = event.target as HTMLTextAreaElement;

    this.contenido = elemento.value;
  }

  /**
   * Guarda un registro en el almacenamiento local.
   */
  async guardarRegistro(): Promise<void> {

    const texto = this.contenido.trim();

    if (!texto || this.guardando) {
      return;
    }

    this.guardando = true;
    this.mensaje = '';

    try {

      await this.offlineStorage.guardarPendiente(texto);

      this.contenido = '';

      await this.cargarRegistros();

      this.mensaje = 'Registro guardado localmente.';

      // Si existe conexión, procesa el registro localmente.
      if (this.networkService.conectado) {
        await this.procesarPendientes();
      }

    } catch (error) {

      console.error('Error al guardar el registro:', error);

      this.mensaje = 'No fue posible guardar el registro.';

    } finally {

      this.guardando = false;
    }
  }

  /**
   * Gestiona los cambios entre conexión y desconexión.
   */
  private async gestionarConexion(conectado: boolean): Promise<void> {

    await this.cargarRegistros();

    // Cuando se recupera la conexión, procesa los pendientes.
    if (this.ultimaConexion === false && conectado) {
      await this.procesarPendientes();
    }

    this.ultimaConexion = conectado;
  }

  /**
   * Consulta los registros almacenados en Ionic Storage.
   */
  private async cargarRegistros(): Promise<void> {

    try {

      this.pendientes =
        await this.offlineStorage.obtenerPendientes();

      this.sincronizados =
        await this.offlineStorage.obtenerSincronizados();

    } catch (error) {

      console.error('Error al consultar los registros:', error);
    }
  }

  /**
   * Procesa los registros pendientes en el almacenamiento local.
   * No representa un envío a un servidor remoto.
   */
  private async procesarPendientes(): Promise<void> {

    if (!this.networkService.conectado || this.procesando) {
      return;
    }

    this.procesando = true;

    try {

      const cantidad =
        await this.offlineStorage.procesarPendientesLocalmente();

      await this.cargarRegistros();

      if (cantidad > 0) {
        this.mensaje =
          `${cantidad} registro(s) procesado(s) localmente.`;
      }

    } catch (error) {

      console.error('Error al procesar registros:', error);

      this.mensaje = 'No fue posible procesar los registros.';

    } finally {

      this.procesando = false;
    }
  }

  /**
   * Libera la suscripción al abandonar la pantalla.
   */
  ngOnDestroy(): void {

    this.suscripcionConexion?.unsubscribe();
  }
}
