
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  IonContent,
  IonSearchbar,
  IonChip,
  IonCard,
  IonCardContent,
  IonButton,
  IonIcon,
  AlertController
} from '@ionic/angular';

import { addIcons } from 'ionicons';
import {
  notificationsOutline
} from 'ionicons/icons';

@Component({
  selector: 'app-inicio',
  templateUrl: './inicio.page.html',
  styleUrls: ['./inicio.page.scss'],
  imports: [
    CommonModule,
    IonContent,
    IonSearchbar,
    IonChip,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon,
    RouterLink
  ],
})
export class InicioPage {

  menuAbiertoPara: string | null = null;

  private temporizadorLongPress: ReturnType<typeof setTimeout> | null = null;

  private posicionInicialX = 0;
  private posicionInicialY = 0;

  constructor(
    private alertController: AlertController
  ) {
    addIcons({
      notificationsOutline
    });
  }

  iniciarLongPress(
    event: TouchEvent | MouseEvent,
    titulo: string
  ) {
    this.cancelarLongPress();

    if (event instanceof TouchEvent) {
      this.posicionInicialX = event.touches[0].clientX;
      this.posicionInicialY = event.touches[0].clientY;
    } else {
      this.posicionInicialX = event.clientX;
      this.posicionInicialY = event.clientY;
    }

    this.temporizadorLongPress = setTimeout(() => {
      this.menuAbiertoPara = titulo;
      this.temporizadorLongPress = null;
    }, 550);
  }

  cancelarPorMovimiento(event: TouchEvent | MouseEvent) {
    let x: number;
    let y: number;

    if (event instanceof TouchEvent) {
      if (event.touches.length === 0) {
        return;
      }

      x = event.touches[0].clientX;
      y = event.touches[0].clientY;
    } else {
      x = event.clientX;
      y = event.clientY;
    }

    const diferenciaX = Math.abs(x - this.posicionInicialX);
    const diferenciaY = Math.abs(y - this.posicionInicialY);

    if (diferenciaX > 10 || diferenciaY > 10) {
      this.cancelarLongPress();
    }
  }

  cancelarLongPress() {
    if (this.temporizadorLongPress !== null) {
      clearTimeout(this.temporizadorLongPress);
      this.temporizadorLongPress = null;
    }
  }

  cerrarMenu() {
    this.menuAbiertoPara = null;
  }

  async verDetalles(
    titulo: string,
    autor: string,
    categoria: string
  ) {
    this.cerrarMenu();

    const alerta = await this.alertController.create({
      header: titulo,
      message: `Autor: ${autor}<br>Categoría: ${categoria}`,
      buttons: ['Cerrar']
    });

    await alerta.present();
  }
}
