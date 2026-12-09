import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';
import type { EstadoBibliotecaPersonal, PrestamoGuardado } from '../../core/models/biblioteca-personal.model';
import { PerfilPage } from './perfil.page';

describe('PerfilPage', () => {
  const clave = 'bookshelf_perfil_local_v1';
  const base: EstadoBibliotecaPersonal = {
    favoritos: [], prestamos: [], descargas: [], solicitudes: [], cargando: false, cargado: true, error: '',
  };
  let estado: BehaviorSubject<EstadoBibliotecaPersonal>;

  beforeEach(() => {
    localStorage.removeItem(clave);
    estado = new BehaviorSubject(base);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), {
        provide: BibliotecaPersonalService,
        useValue: {
          estado$: estado.asObservable(), estadoActual: base, inicializar: async () => undefined,
          esPrestamoActivo: (p: PrestamoGuardado) => p.estado === 'Activo' || p.estado === 'Por devolver',
        },
      }],
    });
  });

  afterEach(() => localStorage.removeItem(clave));

  it('abre como invitado sin copiar una identidad de demostración', () => {
    const fixture = TestBed.createComponent(PerfilPage);
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Lector invitado');
    expect(fixture.nativeElement.textContent).toContain('Mi actividad');
  });

  it('actualiza las métricas de la biblioteca y excluye préstamos devueltos', () => {
    const perfil = TestBed.createComponent(PerfilPage).componentInstance;
    estado.next({
      ...base,
      favoritos: [{ titulo: 'El principito', autor: 'Antoine de Saint-Exupéry', categoria: 'Novela' }],
      prestamos: [
        { id: '1', titulo: 'El principito', autor: 'Antoine', fecha: '2026-12-01', estado: 'Activo' },
        { id: '2', titulo: 'Otro libro', autor: 'Autora', fecha: '2026-12-01', estado: 'Devuelto' },
      ],
    });
    expect(perfil.favoritos()).toBe(1);
    expect(perfil.prestamos()).toBe(1);
  });

  it('valida el correo y conserva el perfil local al volver a abrirlo', () => {
    const perfil = TestBed.createComponent(PerfilPage).componentInstance;
    perfil.abrirEditor();
    perfil.nombre = 'Ada Lovelace';
    perfil.correo = 'correo-invalido';
    perfil.guardarPerfil();
    expect(localStorage.getItem(clave)).toBeNull();
    perfil.correo = 'lectora@example.com';
    perfil.guardarPerfil();
    const reabierto = TestBed.createComponent(PerfilPage).componentInstance;
    reabierto.ionViewWillEnter();
    expect(reabierto.perfil()).toEqual({ nombre: 'Ada Lovelace', correo: 'lectora@example.com' });
    expect(reabierto.iniciales()).toBe('AL');
  });
});
