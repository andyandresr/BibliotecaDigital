import { provideRouter } from '@angular/router';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';
import { OfflineStorageService } from '../../core/services/offline-storage.service';
import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { SesionService } from '../../core/services/sesion.service';
import { BuscarPage } from './buscar.page';

describe('BuscarPage', () => {
  let component: BuscarPage;
  let fixture: ComponentFixture<BuscarPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStorageDePrueba(), provideRouter([]), { provide: SesionService, useValue: { identificado: () => true, usuario: () => null } }],
    });
    fixture = TestBed.createComponent(BuscarPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('muestra en espera un favorito y un préstamo sin darlos por activos', async () => {
    await TestBed.inject(BibliotecaPersonalService).inicializar();
    const libro = component.libros.find((item) => item.id === 'el-origen-de-las-especies');
    if (!libro) throw new Error('Falta el libro de prueba');

    await component.agregarFavorito(libro, new Event('click'));
    await component.registrarPrestamo(libro, new Event('click'));
    fixture.detectChanges();

    const vista = fixture.nativeElement as HTMLElement;
    expect(component.esFavorito(libro)).toBe(false);
    expect(component.tienePrestamo(libro)).toBe(false);
    expect(vista.textContent).toContain('El favorito y el préstamo aparecerán cuando se complete la sincronización.');
    expect(
      vista.querySelector('ion-button[aria-label="Favorito pendiente: El origen de las especies"]'),
    ).not.toBeNull();
    expect(
      vista.querySelector('ion-button[aria-label="Préstamo pendiente: El origen de las especies"]'),
    ).not.toBeNull();

    const almacenamiento = TestBed.inject(OfflineStorageService);
    const alta = await almacenamiento.obtenerOperacionPendiente();
    if (!alta) throw new Error('Falta la solicitud');
    await almacenamiento.confirmarOperacion(alta.id, '2026-12-05T12:00:00.000Z');
    fixture.detectChanges();
    expect(component.esFavorito(libro)).toBe(true);
    expect(component.tienePrestamo(libro)).toBe(false);
  });
});
