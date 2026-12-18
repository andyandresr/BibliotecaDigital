import type { Routes } from '@angular/router';
import { evitarLoginConSesion, requiereLector } from './core/services/acceso-lector.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'bienvenida',
    pathMatch: 'full',
  },
  {
    path: 'bienvenida',
    loadComponent: () => import('./pages/bienvenida/bienvenida.page').then((m) => m.BienvenidaPage),
  },
  {
    path: 'login',
    canActivate: [evitarLoginConSesion],
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'inicio',
    loadComponent: () => import('./pages/inicio/inicio.page').then((m) => m.InicioPage),
  },
  {
    path: 'tabs',
    loadChildren: () => import('./tabs/tabs.routes').then((m) => m.routes),
  },
  {
    path: 'favoritos',
    redirectTo: '/tabs/favoritos',
    pathMatch: 'full',
  },
  {
    path: 'prestamos',
    redirectTo: '/tabs/prestamos',
    pathMatch: 'full',
  },
  {
    path: 'buscar',
    loadComponent: () => import('./pages/buscar/buscar.page').then((m) => m.BuscarPage),
  },
  {
    path: 'bibliotecas-cercanas',
    data: { precargar: false },
    loadComponent: () => import('./pages/bibliotecas-cercanas.page').then(m => m.BibliotecasCercanasPage),
  },
  {
    path: 'lectura/:id',
    data: { precargar: false },
    loadComponent: () => import('./pages/lectura.page').then(m => m.LecturaPage),
  },
  {
    path: 'descargas',
    canActivate: [requiereLector],
    loadComponent: () => import('./pages/descargas-epub.page').then(m => m.DescargasEpubPage),
  },
  {
    path: 'compartir',
    canActivate: [requiereLector],
    loadComponent: () => import('./pages/compartir/compartir.page').then((m) => m.CompartirPage),
  },
  {
    path: 'configuracion',
    canActivate: [requiereLector],
    data: { configuracion: true },
    loadComponent: () => import('./pages/perfil/perfil.page').then((m) => m.PerfilPage),
  },
  {
    path: 'perfil',
    redirectTo: '/tabs/perfil',
    pathMatch: 'full',
  },
];
