
import { Component } from '@angular/core';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonList,
  IonItem,
  IonLabel,
  IonItemSliding,
  IonItemOptions,
  IonItemOption,
  IonIcon
} from '@ionic/angular';

interface LibroFavorito {
  titulo: string;
  autor: string;
  categoria: string;
  zoom: number;
}

@Component({
  selector: 'app-favoritos',
  templateUrl: './favoritos.page.html',
  styleUrls: ['./favoritos.page.scss'],
  imports: [
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonItem,
    IonLabel,
    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonIcon
  ],
})
export class FavoritosPage {

  libros: LibroFavorito[] = [
    {
      titulo: 'El principito',
      autor: 'Antoine de Saint-Exupéry',
      categoria: 'Literatura',
      zoom: 1
    },
    {
      titulo: 'Orgullo y prejuicio',
      autor: 'Jane Austen',
      categoria: 'Romance',
      zoom: 1
    },
    {
      titulo: 'El retrato de Dorian Gray',
      autor: 'Oscar Wilde',
      categoria: 'Clásicos',
      zoom: 1
    }
  ];

  private distanciaInicial = 0;
  private zoomInicial = 1;
  private libroEnZoom: LibroFavorito | null = null;

  eliminarFavorito(titulo: string) {
    this.libros = this.libros.filter(
      libro => libro.titulo !== titulo
    );
  }

  iniciarZoom(event: TouchEvent, libro: LibroFavorito) {
    if (event.touches.length === 2) {
      this.distanciaInicial = this.calcularDistancia(event);
      this.zoomInicial = libro.zoom;
      this.libroEnZoom = libro;
    }
  }

  actualizarZoom(event: TouchEvent, libro: LibroFavorito) {
    if (event.touches.length === 2 && this.distanciaInicial > 0) {
      const distanciaActual = this.calcularDistancia(event);

      const nuevoZoom =
        this.zoomInicial * (distanciaActual / this.distanciaInicial);

      libro.zoom = Math.min(2.5, Math.max(1, nuevoZoom));
    }
  }

  finalizarZoom() {
    if (this.libroEnZoom) {
      this.libroEnZoom.zoom = 1;
    }

    this.distanciaInicial = 0;
    this.libroEnZoom = null;
  }

  private calcularDistancia(event: TouchEvent): number {
    const primerDedo = event.touches[0];
    const segundoDedo = event.touches[1];

    const diferenciaX = segundoDedo.clientX - primerDedo.clientX;
    const diferenciaY = segundoDedo.clientY - primerDedo.clientY;

    return Math.sqrt(
      diferenciaX * diferenciaX +
      diferenciaY * diferenciaY
    );
  }
}
