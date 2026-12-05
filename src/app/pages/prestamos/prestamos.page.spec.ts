import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { PrestamosPage } from './prestamos.page';

describe('PrestamosPage', () => {
  let component: PrestamosPage;
  let fixture: ComponentFixture<PrestamosPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStorageDePrueba()],
    });
    fixture = TestBed.createComponent(PrestamosPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
