import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';
import { OfflineStorageService } from '../../core/services/offline-storage.service';
import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { FavoritosPage } from './favoritos.page';

describe('FavoritosPage', () => {
  let component: FavoritosPage;
  let fixture: ComponentFixture<FavoritosPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStorageDePrueba()],
    });
    fixture = TestBed.createComponent(FavoritosPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('no permite ver la ficha hasta que se confirma el guardado', async () => {
    await TestBed.inject(BibliotecaPersonalService).inicializar();
    const libro = component.libros.find((item) => item.libroId === 'el-principe-feliz');
    if (!libro) throw new Error('Falta el libro de prueba');

    fixture.detectChanges();
    const antes = fixture.nativeElement as HTMLElement;
    expect(antes.querySelector('button[aria-label="Opciones de El príncipe feliz"]')).not.toBeNull();
    expect(component.estaGuardado(libro)).toBe(false);

    await component.cambiarDescarga(libro, new Event('click'));
    fixture.detectChanges();
    const vista = fixture.nativeElement as HTMLElement;
    expect(component.estaGuardado(libro)).toBe(false);
    expect(vista.textContent).toContain('La descarga se iniciará cuando recuperes la conexión a internet.');
    component.alternarFicha(libro, new Event('click'));
    expect(component.fichaVisible(libro)).toBeFalsy();

    const almacenamiento = TestBed.inject(OfflineStorageService);
    const alta = await almacenamiento.obtenerOperacionPendiente();
    if (!alta) throw new Error('Falta la solicitud');
    await almacenamiento.confirmarOperacion(alta.id, '2026-12-05T12:00:00.000Z');
    fixture.detectChanges();
    expect(component.estaGuardado(libro)).toBe(true);
    component.alternarFicha(libro, new Event('click'));
    fixture.detectChanges();
    expect(component.fichaVisible(libro)?.titulo).toBe('El príncipe feliz');
    expect(vista.querySelector('[aria-label="Ficha guardada sin conexión"]')).not.toBeNull();
  });
});
