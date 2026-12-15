import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import type { Libro } from '../core/models/libro.model';
import { LecturaEpubService } from '../core/services/lectura-epub.service';
import { LibroService } from '../core/services/libro.service';

@Component({
  standalone: true,
  selector: 'app-descargas-epub',
  imports: [IonContent, RouterLink],
  styleUrl: './descargas-epub.page.scss',
  template: `
    <ion-content>
      <main>
        <nav class="enlaces" aria-label="Navegación de descargas"><a routerLink="/tabs/buscar">Volver a Buscar</a></nav>
        <h1>Mis descargas</h1>
        <p>Estos libros completos se guardan en este dispositivo para leer sin internet.</p>
        @if (cargando()) { <p role="status">Cargando descargas…</p> }
        @else if (error()) { <p role="alert">No se pudieron consultar tus descargas.</p> }
        @else if (!libros().length) {
          <p>Aún no tienes libros descargados. En Buscar, abre un libro marcado como EPUB y toca Descargar EPUB.</p>
        } @else {
          <ul class="lista">
            @for (libro of libros(); track libro.id) {
              <li><strong>{{ libro.titulo }}</strong><span>{{ libro.autor }}</span>
                <a [routerLink]="['/lectura', libro.id]" [queryParams]="{ desde: 'descargas' }" [attr.aria-label]="'Leer sin conexión: ' + libro.titulo">Leer sin conexión</a>
              </li>
            }
          </ul>
        }
      </main>
    </ion-content>
  `,
})
export class DescargasEpubPage {
  private readonly servicio = inject(LecturaEpubService);
  private readonly catalogo = inject(LibroService);
  readonly libros = signal<Libro[]>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);

  async ionViewWillEnter(): Promise<void> {
    this.cargando.set(true);
    this.error.set(false);
    try {
      const ids = await this.servicio.descargas();
      this.libros.set(this.catalogo.obtenerLibros().filter(libro => ids.includes(libro.id)));
    } catch {
      this.error.set(true);
    } finally {
      this.cargando.set(false);
    }
  }
}
