import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  AlertController,
  IonContent,
  IonSearchbar,
  IonButton,
  IonIcon,
  IonChip
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { filterOutline } from 'ionicons/icons';
import type { Subscription } from 'rxjs';

import type { Libro } from '../../core/models/libro.model';
import type { EstadoBibliotecaPersonal } from '../../core/models/biblioteca-personal.model';
import { LibroService } from '../../core/services/libro.service';
import { SesionService } from '../../core/services/sesion.service';
import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';

@Component({
  selector: 'app-buscar',
  standalone: true,
  templateUrl: './buscar.page.html',
  styleUrls: ['./buscar.page.scss'],
  imports: [
    FormsModule,
    RouterLink,
    IonContent,
    IonSearchbar,
    IonButton,
    IonIcon,
    IonChip
  ],
})
export class BuscarPage implements OnInit, OnDestroy {
  readonly sesion = inject(SesionService);
  private readonly alertas = inject(AlertController);
  private readonly router = inject(Router);

  termino = '';
  categoriaSeleccionada = 'Todos';
  mostrarFiltros = false;
  soloDisponibles = false;
  readonly categorias = ['Todos', 'Novela', 'Educación', 'Ciencia', 'Historia'];
  readonly libros: Libro[];
  estado: EstadoBibliotecaPersonal;
  errorCarga = '';
  mensajes: Record<string, string> = {};
  accionActual: { libroId: string; tipo: 'favorito' | 'prestamo' } | null = null;

  private suscripcion?: Subscription;
  private ultimoLibroAccionId: string | null = null;

  constructor(
    private readonly libroService: LibroService,
    private readonly biblioteca: BibliotecaPersonalService,
    private readonly changeDetector: ChangeDetectorRef
  ) {
    this.libros = this.libroService.obtenerLibros();
    this.estado = this.biblioteca.estadoActual;
    addIcons({ 'filter-outline': filterOutline });
  }

  async ngOnInit(): Promise<void> {
    if (!this.sesion.identificado()) return;
    this.suscripcion = this.biblioteca.estado$.subscribe(estado => {
      this.estado = estado;
      this.errorCarga = estado.error;
      this.changeDetector.markForCheck();
    });

    await this.cargarBiblioteca();
  }

  ngOnDestroy(): void {
    this.suscripcion?.unsubscribe();
  }

  get ocupado(): boolean {
    if (!this.sesion.identificado()) return false;
    return this.accionActual !== null ||
      this.estado.cargando ||
      !this.estado.cargado ||
      Boolean(this.estado.error);
  }

  async cargarBiblioteca(reintentar = false): Promise<void> {
    if (this.accionActual !== null) {
      return;
    }

    this.errorCarga = '';
    this.changeDetector.markForCheck();

    try {
      if (reintentar) {
        await this.biblioteca.recargar();
      } else {
        await this.biblioteca.inicializar();
      }
    } catch (error) {
      console.error('Error al cargar la colección personal:', error);
      this.errorCarga = error instanceof Error
        ? error.message
        : 'No se pudo cargar tu colección. Inténtalo de nuevo.';
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  seleccionarCategoria(categoria: string): void {
    this.categoriaSeleccionada = categoria;
  }

  esFavorito(libro: Libro): boolean {
    return this.biblioteca.esFavorito(libro.id);
  }

  tienePrestamo(libro: Libro): boolean {
    return this.biblioteca.tienePrestamoActivo(libro.id);
  }

  favoritoPendiente(libro: Libro): boolean {
    return this.biblioteca.solicitudPendiente('favoritos', libro.id);
  }

  prestamoPendiente(libro: Libro): boolean {
    return this.biblioteca.solicitudPendiente('prestamos', libro.id);
  }

  estaDisponible(libro: Libro): boolean {
    return libro.disponible === true && !this.tienePrestamo(libro);
  }

  get librosFiltrados(): Libro[] {
    const busqueda = this.normalizarTexto(this.termino ?? '');

    return this.libros.filter(libro => {
      const coincideBusqueda =
        this.normalizarTexto(libro.titulo).includes(busqueda) ||
        this.normalizarTexto(libro.autor).includes(busqueda);

      const coincideCategoria =
        this.categoriaSeleccionada === 'Todos' ||
        libro.categoria === this.categoriaSeleccionada;

      const coincideDisponibilidad =
        !this.soloDisponibles || this.estaDisponible(libro);

      return coincideBusqueda && coincideCategoria && coincideDisponibilidad;
    });
  }

  get mensajeFueraDeLista(): string {
    const id = this.ultimoLibroAccionId;

    if (!id || this.librosFiltrados.some(libro => libro.id === id)) {
      return '';
    }

    const mensaje = this.mensajes[id];
    const libro = this.libros.find(item => item.id === id);

    return mensaje && libro ? `${libro.titulo}: ${mensaje}` : '';
  }

  async agregarFavorito(libro: Libro, event: Event): Promise<void> {
    event.stopPropagation();
    if (!this.sesion.identificado()) {
      await this.pedirIdentificacion('Inicia sesión para guardar este libro en tus favoritos.');
      return;
    }

    if (this.ocupado || this.esFavorito(libro) || this.favoritoPendiente(libro)) {
      return;
    }

    this.accionActual = { libroId: libro.id, tipo: 'favorito' };
    this.mensajes[libro.id] = '';
    this.changeDetector.markForCheck();

    try {
      await this.biblioteca.agregarFavorito(libro);
    } catch (error) {
      console.error('Error al añadir el favorito:', error);
      this.mensajes[libro.id] = error instanceof Error
        ? error.message
        : 'No se pudo añadir este favorito. Inténtalo de nuevo.';
    } finally {
      this.ultimoLibroAccionId = libro.id;
      this.accionActual = null;
      this.changeDetector.markForCheck();
    }
  }

  async registrarPrestamo(libro: Libro, event: Event): Promise<void> {
    event.stopPropagation();
    if (!this.sesion.identificado()) {
      await this.pedirIdentificacion('Inicia sesión para solicitar este préstamo.');
      return;
    }

    if (this.ocupado || !this.estaDisponible(libro) || this.prestamoPendiente(libro)) {
      return;
    }

    this.accionActual = { libroId: libro.id, tipo: 'prestamo' };
    this.mensajes[libro.id] = '';
    this.changeDetector.markForCheck();

    try {
      await this.biblioteca.registrarPrestamo(libro);
    } catch (error) {
      console.error('Error al registrar el préstamo:', error);
      this.mensajes[libro.id] = error instanceof Error
        ? error.message
        : 'No se pudo registrar este préstamo. Inténtalo de nuevo.';
    } finally {
      this.ultimoLibroAccionId = libro.id;
      this.accionActual = null;
      this.changeDetector.markForCheck();
    }
  }

  private async pedirIdentificacion(mensaje: string): Promise<void> {
    const alerta = await this.alertas.create({
      header: 'Identifícate en BookShelf',
      message: mensaje,
      buttons: [
        { text: 'Seguir explorando', role: 'cancel' },
        { text: 'Iniciar sesión', handler: () => { void this.router.navigateByUrl('/login'); } },
      ],
    });
    await alerta.present();
  }

  private normalizarTexto(valor: string): string {
    return valor.trim().toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
