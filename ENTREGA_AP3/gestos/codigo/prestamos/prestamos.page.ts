
import { Component } from '@angular/core';
import { DatePipe } from '@angular/common';

import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonList,
  IonItem,
  IonLabel,
  IonRefresher,
  IonRefresherContent,
  IonBadge
} from '@ionic/angular';

@Component({
  selector: 'app-prestamos',
  templateUrl: './prestamos.page.html',
  styleUrls: ['./prestamos.page.scss'],
  imports: [
    DatePipe,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonItem,
    IonLabel,
    IonRefresher,
    IonRefresherContent,
    IonBadge
  ],
})
export class PrestamosPage {

  prestamos = [
    {
      titulo: 'El principito',
      autor: 'Antoine de Saint-Exupéry',
      fecha: '20 de noviembre de 2026',
      estado: 'Activo'
    },
    {
      titulo: 'Orgullo y prejuicio',
      autor: 'Jane Austen',
      fecha: '25 de noviembre de 2026',
      estado: 'Activo'
    },
    {
      titulo: 'Sherlock Holmes',
      autor: 'Arthur Conan Doyle',
      fecha: '15 de noviembre de 2026',
      estado: 'Por devolver'
    }
  ];

  ultimaActualizacion = new Date();

  actualizarPrestamos(event: CustomEvent) {
    setTimeout(() => {
      this.ultimaActualizacion = new Date();

      (event.target as HTMLIonRefresherElement).complete();
    }, 1200);
  }
}
