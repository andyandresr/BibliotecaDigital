import { Injectable } from '@angular/core';
import type { Libro } from '../models/libro.model';

@Injectable({
  providedIn: 'root'
})
export class LibroService {

  private readonly catalogo: Libro[] = [
    {
      id: 'el-principe-feliz',
      titulo: 'El príncipe feliz',
      autor: 'Oscar Wilde',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-blue',
      iniciales: 'PF',
      estiloPortada: 'cover-principe-feliz',
      destacado: true
    },
    {
      id: 'orgullo-y-prejuicio',
      titulo: 'Orgullo y prejuicio',
      autor: 'Jane Austen',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-cream',
      iniciales: 'OP',
      estiloPortada: 'cover-orgullo',
      destacado: true
    },
    {
      id: 'el-retrato-de-dorian-gray',
      titulo: 'El retrato de Dorian Gray',
      autor: 'Oscar Wilde',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-dorian',
      iniciales: 'DG',
      estiloPortada: 'cover-dorian',
      destacado: true
    },
    {
      id: 'sherlock-holmes',
      titulo: 'Sherlock Holmes: El sabueso de los Baskerville',
      autor: 'Arthur Conan Doyle',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-sherlock',
      iniciales: 'SH',
      estiloPortada: 'cover-sherlock',
      destacado: true
    },
    {
      id: 'don-quijote-de-la-mancha',
      titulo: 'Don Quijote de la Mancha',
      autor: 'Miguel de Cervantes',
      categoria: 'Historia',
      disponible: true,
      colorPortada: 'cover-orange',
      iniciales: 'DQ',
      destacado: false
    },
    {
      id: 'lazarillo-de-tormes',
      titulo: 'Lazarillo de Tormes',
      autor: 'Anónimo',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-green',
      iniciales: 'LT',
      destacado: false
    },
    {
      id: 'miau',
      titulo: 'Miau',
      autor: 'Benito Pérez Galdós',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-blue',
      iniciales: 'MI',
      destacado: false
    },
    {
      id: 'maria-jorge-isaacs',
      titulo: 'María',
      autor: 'Jorge Isaacs',
      categoria: 'Novela',
      disponible: true,
      colorPortada: 'cover-green',
      iniciales: 'MA',
      destacado: false
    },
    {
      id: 'el-origen-de-las-especies',
      titulo: 'El origen de las especies',
      autor: 'Charles Darwin',
      categoria: 'Ciencia',
      disponible: true,
      colorPortada: 'cover-green',
      iniciales: 'OE',
      destacado: false
    },
    {
      id: 'emilio-o-de-la-educacion',
      titulo: 'Emilio, o De la educación',
      autor: 'Jean-Jacques Rousseau',
      categoria: 'Educación',
      disponible: true,
      colorPortada: 'cover-orange',
      iniciales: 'EE',
      destacado: false
    }
  ];

  obtenerLibros(): Libro[] {
    return this.catalogo.map(libro => ({ ...libro }));
  }

  obtenerLibrosDestacados(): Libro[] {
    return this.catalogo
      .filter(libro => libro.destacado)
      .map(libro => ({ ...libro }));
  }

  obtenerLibroPorId(id: string): Libro | undefined {
    const libro = this.catalogo.find(item => item.id === id);
    return libro ? { ...libro } : undefined;
  }
}
