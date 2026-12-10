
import type { Routes } from '@angular/router';

import { TabsPage } from './tabs.page';
import { esLector } from '../core/services/acceso-lector.guard';

export const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      {
        path: 'inicio',
        loadComponent: () =>
          import('../pages/inicio/inicio.page').then((m) => m.InicioPage),
      },
      {
        path: 'buscar',
        loadComponent: () =>
          import('../pages/buscar/buscar.page').then((m) => m.BuscarPage),
      },
      {
        path: 'favoritos',
        canMatch: [esLector],
        loadComponent: () =>
          import('../pages/favoritos/favoritos.page').then((m) => m.FavoritosPage),
      },
      {
        path: 'favoritos',
        data: { seccion: 'favoritos' },
        loadComponent: () => import('../pages/acceso-invitado.page').then(m => m.AccesoInvitadoPage),
      },
      {
        path: 'prestamos',
        canMatch: [esLector],
        loadComponent: () =>
          import('../pages/prestamos/prestamos.page').then((m) => m.PrestamosPage),
      },
      {
        path: 'prestamos',
        data: { seccion: 'prestamos' },
        loadComponent: () => import('../pages/acceso-invitado.page').then(m => m.AccesoInvitadoPage),
      },
      {
        path: 'perfil',
        canMatch: [esLector],
        loadComponent: () =>
          import('../pages/perfil/perfil.page').then((m) => m.PerfilPage),
      },
      {
        path: 'perfil',
        data: { seccion: 'perfil' },
        loadComponent: () => import('../pages/acceso-invitado.page').then(m => m.AccesoInvitadoPage),
      },
      {
        path: '',
        redirectTo: '/tabs/inicio',
        pathMatch: 'full',
      },
    ],
  },
];
