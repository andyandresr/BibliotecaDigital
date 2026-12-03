
import type { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'bienvenida', pathMatch: 'full' },

  {
    path: 'bienvenida',
    loadComponent: () =>
      import('./pages/bienvenida/bienvenida.page')
        .then((m) => m.BienvenidaPage)
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login.page')
        .then((m) => m.LoginPage)
  },
  {
    path: 'inicio',
    loadComponent: () =>
      import('./pages/inicio/inicio.page')
        .then((m) => m.InicioPage)
  },
  {
    path: 'tabs',
    loadChildren: () =>
      import('./tabs/tabs.routes').then((m) => m.routes)
  },
  {
    path: 'favoritos',
    loadComponent: () =>
      import('./pages/favoritos/favoritos.page')
        .then((m) => m.FavoritosPage)
  },
  {
    path: 'prestamos',
    loadComponent: () =>
      import('./pages/prestamos/prestamos.page')
        .then((m) => m.PrestamosPage)
  },
  {
    path: 'buscar',
    loadComponent: () =>
      import('./pages/buscar/buscar.page')
        .then((m) => m.BuscarPage)
  },
  {
    path: 'perfil',
    loadComponent: () =>
      import('./pages/perfil/perfil.page')
        .then((m) => m.PerfilPage)
  },
  {
    path: 'detector_red',
    loadComponent: () =>
      import('./pages/detector-red/detector-red.page')
        .then((m) => m.DetectorRedPage)
  },
  {
    path: 'modo_offline',
    loadComponent: () =>
      import('./pages/modo-offline/modo-offline.page')
        .then((m) => m.ModoOfflinePage)
  }
];
