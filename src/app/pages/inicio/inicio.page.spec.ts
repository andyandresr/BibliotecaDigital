import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import type { EstadoSincronizacion } from '../../core/models/sincronizacion.model';
import { SincronizacionService } from '../../core/services/sincronizacion.service';

import { provideStorageDePrueba } from '../../testing/storage-de-prueba';

import { AvisoSincronizacionInicioService } from './aviso-sincronizacion-inicio.service';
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

  it('filtra los libros por categoría', () => {
    const inicio = TestBed.createComponent(InicioPage).componentInstance;
    inicio.seleccionarCategoria('Ciencia');

    expect(inicio.librosFiltrados.length).toBeGreaterThan(0);
    expect(inicio.librosFiltrados.every(libro => libro.categoria === 'Ciencia')).toBe(true);
  });

  it('muestra los avisos de pendientes y confirmación sin referencias técnicas', () => {
    const base: EstadoSincronizacion = {
      conectado: false,
      sincronizando: false,
      pendientes: 3,
      confirmadas: 18,
      confirmadasEnSesion: 0,
      error: '',
    };
    const estado = new BehaviorSubject(base);
    const recientes = new BehaviorSubject(0);
    TestBed.overrideProvider(SincronizacionService, {
      useValue: { estado$: estado.asObservable() },
    });
    TestBed.overrideProvider(AvisoSincronizacionInicioService, {
      useValue: { confirmacionesRecientes$: recientes.asObservable() },
    });
    const fixture = TestBed.createComponent(InicioPage);
    const aviso = () => (fixture.nativeElement as HTMLElement).querySelector('.sync-notice');
    fixture.detectChanges();

    expect(aviso()?.textContent).toContain('3 transacciones pendientes de sincronizar.');
    expect(aviso()?.textContent).toContain('Se sincronizarán cuando recuperes la conexión a internet.');

    estado.next({ ...base, pendientes: 1 });
    fixture.detectChanges();
    expect(aviso()?.textContent).toContain('1 transacción pendiente de sincronizar.');

    estado.next({ ...base, conectado: true, pendientes: 0, confirmadas: 21, confirmadasEnSesion: 3 });
    recientes.next(3);
    fixture.detectChanges();
    expect(aviso()?.querySelector('p')?.textContent?.trim()).toBe('3 operaciones confirmadas');
  });
});
