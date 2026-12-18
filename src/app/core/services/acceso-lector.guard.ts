import { inject } from '@angular/core';
import { type CanActivateFn, type CanMatchFn, RedirectCommand, Router } from '@angular/router';
import { SesionService } from './sesion.service';

export const esLector: CanMatchFn = async () => {
  const sesion = inject(SesionService);
  await sesion.inicializar();
  return sesion.identificado();
};

export const requiereLector: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);
  await sesion.inicializar();
  return sesion.identificado() || router.createUrlTree(['/login']);
};

export const evitarLoginConSesion: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);
  await sesion.inicializar();
  return sesion.identificado()
    ? new RedirectCommand(router.createUrlTree(['/tabs/inicio']), { replaceUrl: true })
    : true;
};
