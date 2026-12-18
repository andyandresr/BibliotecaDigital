
import { Component, effect, inject } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular';
import { Router, RouterLink } from '@angular/router';
import { SesionService } from '../../core/services/sesion.service';

@Component({
  selector: 'app-bienvenida',
  templateUrl: './bienvenida.page.html',
  styleUrls: ['./bienvenida.page.scss'],
  imports: [IonContent, IonButton, RouterLink],
})
export class BienvenidaPage {
  constructor() {
    const sesion = inject(SesionService);
    const router = inject(Router);

    effect(() => {
      if (sesion.identificado()) {
        void router.navigateByUrl('/tabs/inicio', { replaceUrl: true });
      }
    });
  }
}
