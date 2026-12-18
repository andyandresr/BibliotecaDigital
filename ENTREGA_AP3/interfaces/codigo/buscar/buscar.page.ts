
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent,
  IonSearchbar,
  IonButton,
  IonIcon,
  IonChip,
  IonLabel
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { filterOutline } from 'ionicons/icons';

@Component({
  selector: 'app-buscar',
  templateUrl: './buscar.page.html',
  styleUrls: ['./buscar.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonSearchbar,
    IonButton,
    IonIcon,
    IonChip,
    IonLabel
  ],
})
export class BuscarPage {
  termino = '';
  categoriaSeleccionada = 'Todos';
  mostrarFiltros = false;
  soloDisponibles = false;

  categorias = ['Todos', 'Novela', 'Educación', 'Ciencia', 'Historia'];

  libros = [
    {
      titulo: 'El principito',
      autor: 'Antoine de Saint-Exupéry',
      categoria: 'Novela',
      disponible: true,
      color: 'cover-blue',
      inicial: 'EP'
    },
    {
      titulo: 'Don Quijote de la Mancha',
      autor: 'Miguel de Cervantes',
      categoria: 'Historia',
      disponible: true,
      color: 'cover-orange',
      inicial: 'DQ'
    },
    {
      titulo: 'Cien años de soledad',
      autor: 'Gabriel García Márquez',
      categoria: 'Novela',
      disponible: false,
      color: 'cover-green',
      inicial: 'CS'
    },
    {
      titulo: 'Orgullo y prejuicio',
      autor: 'Jane Austen',
      categoria: 'Novela',
      disponible: true,
      color: 'cover-cream',
      inicial: 'OP'
    }
  ];

  constructor() {
    addIcons({ filterOutline });
  }

  seleccionarCategoria(categoria: string) {
    this.categoriaSeleccionada = categoria;
  }

  get librosFiltrados() {
    const busqueda = this.termino.trim().toLowerCase();

    return this.libros.filter((libro) => {
      const coincideBusqueda =
        libro.titulo.toLowerCase().includes(busqueda) ||
        libro.autor.toLowerCase().includes(busqueda);

      const coincideCategoria =
        this.categoriaSeleccionada === 'Todos' ||
        libro.categoria === this.categoriaSeleccionada;

      const coincideDisponibilidad =
        !this.soloDisponibles || libro.disponible;

      return coincideBusqueda && coincideCategoria && coincideDisponibilidad;
    });
  }
}
