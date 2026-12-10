import { inject } from '@angular/core';
import { type CanActivateFn, type CanMatchFn, Router } from '@angular/router';
import { SesionService } from './sesion.service';

export const esLector: CanMatchFn = () => inject(SesionService).identificado();

export const requiereLector: CanActivateFn = () => inject(SesionService).identificado()
  || inject(Router).createUrlTree(['/login']);
