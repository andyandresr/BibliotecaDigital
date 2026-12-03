
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  IonContent,
  IonCard,
  IonCardContent,
  IonIcon,
  IonButton
} from '@ionic/angular';

import { addIcons } from 'ionicons';

import {
  wifiOutline,
  cloudOfflineOutline,
  radioOutline
} from 'ionicons/icons';

import { NetworkService } from '../../core/services/network.service';

@Component({
  selector: 'app-detector-red',
  templateUrl: './detector-red.page.html',
  styleUrls: ['./detector-red.page.scss'],
  imports: [
    CommonModule,
    RouterLink,
    IonContent,
    IonCard,
    IonCardContent,
    IonIcon,
    IonButton
  ],
})
export class DetectorRedPage {

  conectado$ = this.networkService.conectado$;

  constructor(private networkService: NetworkService) {
    addIcons({
      wifiOutline,
      cloudOfflineOutline,
      radioOutline
    });
  }
}
