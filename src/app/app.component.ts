import { Component, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';

import {
  IonApp,
  IonButton,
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
  notificationsOutline,
  personOutline
} from 'ionicons/icons';

import { TemaService } from './core/services/tema.service';
import { SesionService } from './core/services/sesion.service';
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
    IonButton,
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
  private readonly router = inject(Router);
  readonly mostrarCampana = toSignal(
    this.router.events.pipe(
      filter((evento): evento is NavigationEnd => evento instanceof NavigationEnd),
      map(evento => this.esInicio(evento.urlAfterRedirects)),
    ),
    { initialValue: this.esInicio(this.router.url) },
  );

  private esInicio(url: string): boolean {
    const ruta = url.split(/[?#]/, 1)[0];
    return ruta === '/inicio' || ruta === '/tabs/inicio';
  }

  constructor(
    private readonly networkService: NetworkService,
    private readonly sincronizacionService: SincronizacionService,
    avisoSincronizacionInicio: AvisoSincronizacionInicioService
  ) {
    inject(TemaService);
    addIcons({
      homeOutline,
      searchOutline,
      heartOutline,
      bookOutline,
      notificationsOutline,
      personOutline
    });

    const sesion = inject(SesionService);
    effect(() => {
      if (sesion.identificado()) {
        avisoSincronizacionInicio.iniciar();
        this.sincronizacionService.iniciar();
      }
    });
    void this.networkService.inicializarConexion();
  }
}
