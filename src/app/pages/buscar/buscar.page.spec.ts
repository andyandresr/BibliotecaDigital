import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { BuscarPage } from './buscar.page';

describe('BuscarPage', () => {
  let component: BuscarPage;
  let fixture: ComponentFixture<BuscarPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStorageDePrueba()],
    });
    fixture = TestBed.createComponent(BuscarPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
