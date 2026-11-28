
import { Component } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-bienvenida',
  templateUrl: './bienvenida.page.html',
  styleUrls: ['./bienvenida.page.scss'],
  imports: [IonContent, IonButton, RouterLink],
})
export class BienvenidaPage {}
