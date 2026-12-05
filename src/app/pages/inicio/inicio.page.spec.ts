import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { InicioPage } from './inicio.page';

describe('InicioPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideStorageDePrueba()],
    });
  });

  it('muestra la biblioteca al abrir Inicio', () => {
    const fixture = TestBed.createComponent(InicioPage);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Hola, lector');
  });

  it('encuentra libros por autor aunque la búsqueda no tenga tildes', () => {
    const inicio = TestBed.createComponent(InicioPage).componentInstance;
    inicio.actualizarBusqueda('garcia marquez');

    expect(inicio.librosFiltrados.map(({ titulo }) => titulo)).toEqual(['Cien años de soledad']);
  });
});
