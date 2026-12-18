
import { Injectable, importProvidersFrom, inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
  type PreloadingStrategy,
} from '@angular/router';
import { EMPTY } from 'rxjs';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { IonicStorageModule } from '@ionic/storage-angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { SesionService } from './app/core/services/sesion.service';

@Injectable({ providedIn: 'root' })
class PrecargaBookShelf implements PreloadingStrategy {
  preload(route: Parameters<PreloadingStrategy['preload']>[0], load: Parameters<PreloadingStrategy['preload']>[1]) {
    return route.data?.['precargar'] === false ? EMPTY : load();
  }
}

bootstrapApplication(AppComponent, {
  providers: [
    provideAppInitializer(() => { void inject(SesionService).inicializar(); }),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    provideRouter(routes, withPreloading(PrecargaBookShelf), withComponentInputBinding()),
    importProvidersFrom(IonicStorageModule.forRoot()),
  ],
});
