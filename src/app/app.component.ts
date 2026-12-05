import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  IonApp,
  IonRouterOutlet,
  IonSplitPane,
  IonMenu,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonList,
  IonMenuToggle,
  IonItem,
  IonIcon,
  IonLabel
} from '@ionic/angular';

import { addIcons } from 'ionicons';
import {
  homeOutline,
  searchOutline,
  heartOutline,
  bookOutline,
  personOutline
} from 'ionicons/icons';

import { SincronizacionService } from './core/services/sincronizacion.service';
import { NetworkService } from './core/services/network.service';
import { AvisoSincronizacionInicioService } from './pages/inicio/aviso-sincronizacion-inicio.service';
import { NetworkStatusComponent } from './shared/components/network-status/network-status.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [
    RouterLink,
    IonApp,
    IonRouterOutlet,
    IonSplitPane,
    IonMenu,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonMenuToggle,
    IonItem,
    IonIcon,
    IonLabel,
    NetworkStatusComponent
  ],
})
export class AppComponent {

  constructor(
    private readonly networkService: NetworkService,
    private readonly sincronizacionService: SincronizacionService,
    avisoSincronizacionInicio: AvisoSincronizacionInicioService
  ) {
    addIcons({
      homeOutline,
      searchOutline,
      heartOutline,
      bookOutline,
      personOutline
    });

    avisoSincronizacionInicio.iniciar();
    this.sincronizacionService.iniciar();
    void this.networkService.inicializarConexion();
  }
}
