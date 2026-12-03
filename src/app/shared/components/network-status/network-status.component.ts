
import {
  Component,
  OnDestroy,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  IonButton,
  IonIcon
} from '@ionic/angular';

import { addIcons } from 'ionicons';

import {
  cloudDoneOutline,
  cloudOfflineOutline
} from 'ionicons/icons';

import { Subscription } from 'rxjs';

import { NetworkService } from '../../../core/services/network.service';

@Component({
  selector: 'app-network-status',
  templateUrl: './network-status.component.html',
  styleUrls: ['./network-status.component.scss'],
  imports: [
    CommonModule,
    RouterLink,
    IonButton,
    IonIcon
  ]
})
export class NetworkStatusComponent implements OnDestroy {

  mostrarIndicador = false;
  conectado = true;

  private estadoAnterior: boolean | null = null;

  private temporizador: ReturnType<typeof setTimeout> | null = null;

  private suscripcionConexion?: Subscription;

  constructor(
    private networkService: NetworkService,
    private changeDetector: ChangeDetectorRef
  ) {

    addIcons({
      cloudDoneOutline,
      cloudOfflineOutline
    });

    this.suscripcionConexion =
      this.networkService.conectado$.subscribe(conectado => {

        // Estado inicial.
        if (this.estadoAnterior === null) {
          this.conectado = conectado;
          this.mostrarIndicador = !conectado;

          this.estadoAnterior = conectado;

          this.changeDetector.markForCheck();
          return;
        }

        // Se perdió la conexión.
        if (this.estadoAnterior && !conectado) {

          this.cancelarTemporizador();

          this.conectado = false;
          this.mostrarIndicador = true;
        }

        // Se recuperó la conexión.
        if (!this.estadoAnterior && conectado) {

          this.conectado = true;
          this.mostrarIndicador = true;

          this.cancelarTemporizador();

          this.temporizador = setTimeout(() => {

            this.mostrarIndicador = false;
            this.temporizador = null;

            this.changeDetector.markForCheck();

          }, 3000);
        }

        this.estadoAnterior = conectado;

        // Notifica a Angular que debe actualizar la interfaz.
        this.changeDetector.markForCheck();
      });
  }

  private cancelarTemporizador(): void {

    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }

  ngOnDestroy(): void {

    this.suscripcionConexion?.unsubscribe();

    this.cancelarTemporizador();
  }
}
