import { Router } from '@angular/router';
import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit, viewChild } from '@angular/core';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonList,
  IonItem,

  IonItemSliding,
  IonItemOptions,
  IonItemOption,
  IonIcon,
  IonButton,
  IonSpinner,
  IonPopover
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudDownloadOutline, documentTextOutline, trashOutline } from 'ionicons/icons';
import type { Subscription } from 'rxjs';

import type { Libro } from '../../core/models/libro.model';
import type { FavoritoGuardado } from '../../core/models/biblioteca-personal.model';
import { EDICIONES, LecturaEpubService } from '../../core/services/lectura-epub.service';
import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';

interface LibroFavorito extends FavoritoGuardado {
  zoom: number;
}

@Component({
  selector: 'app-favoritos',
  standalone: true,
  templateUrl: './favoritos.page.html',
  styleUrls: ['./favoritos.page.scss'],
  imports: [
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonItem,

    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonIcon,
    IonButton,
    IonSpinner,
    IonPopover
  ],
})
export class FavoritosPage implements OnInit, OnDestroy {

  readonly menu = viewChild(IonPopover);
  private readonly router = inject(Router);
  private origenPortada?: { x: number; y: number };
  private gestoPortada = false;
  private readonly lectura = inject(LecturaEpubService);
  libroDelMenu: LibroFavorito | null = null;
  eventoMenu?: Event;
  libros: LibroFavorito[] = [];
  cargandoFavoritos = true;
  favoritosCargados = false;
  errorCarga = '';
  operandoClave: string | null = null;
  accionOffline: 'guardar' | 'quitar' | null = null;
  eliminandoClave: string | null = null;
  mensajes: Record<string, string> = {};
  fichaAbiertaClave: string | null = null;

  private suscripcion?: Subscription;
  private distanciaInicial = 0;
  private zoomInicial = 1;
  private libroEnZoom: LibroFavorito | null = null;

  constructor(
    private readonly biblioteca: BibliotecaPersonalService,
    private readonly changeDetector: ChangeDetectorRef
  ) {
    addIcons({ 'trash-outline': trashOutline, 'cloud-download-outline': cloudDownloadOutline, 'document-text-outline': documentTextOutline });
  }

  get ocupado(): boolean {
    return this.cargandoFavoritos ||
      this.operandoClave !== null ||
      this.eliminandoClave !== null;
  }

  async ngOnInit(): Promise<void> {
    this.suscripcion = this.biblioteca.estado$.subscribe(estado => {
      const zoomAnterior = new Map(
        this.libros.map(libro => [this.claveFavorito(libro), libro.zoom])
      );
      const claveEnZoom = this.libroEnZoom
        ? this.claveFavorito(this.libroEnZoom)
        : null;

      this.libros = estado.favoritos.map(libro => ({
        ...libro,
        zoom: zoomAnterior.get(this.claveFavorito(libro)) ?? 1
      })).reverse();
      this.ordenarPorLectura();
      this.libroEnZoom = claveEnZoom
        ? this.libros.find(libro => this.claveFavorito(libro) === claveEnZoom) ?? null
        : null;
      this.cargandoFavoritos = estado.cargando;
      this.favoritosCargados = estado.cargado;
      this.errorCarga = estado.error;

      if (
        this.fichaAbiertaClave &&
        !this.libros.some(libro =>
          this.claveFavorito(libro) === this.fichaAbiertaClave &&
          this.estaGuardado(libro)
        )
      ) {
        this.fichaAbiertaClave = null;
      }

      this.changeDetector.markForCheck();
    });

    try {
      await this.biblioteca.inicializar();
    } catch (error) {
      this.errorCarga = this.mensajeError(
        error,
        'No se pudieron cargar tus favoritos. Inténtalo de nuevo.'
      );
    } finally {
      this.cargandoFavoritos = this.biblioteca.estadoActual.cargando;
      this.changeDetector.markForCheck();
    }
  }

  ionViewWillEnter(): void {
    this.ordenarPorLectura();
    this.changeDetector.markForCheck();
  }

  private ordenarPorLectura(): void {
    const fechas = new Map(this.libros.map(libro => [libro, this.lectura.ultimaLectura(this.claveFavorito(libro))]));
    this.libros.sort((a, b) => (fechas.get(b) ?? 0) - (fechas.get(a) ?? 0));
  }

  abrirMenu(libro: LibroFavorito, evento: Event): void {
    evento.stopPropagation();
    this.eventoMenu = evento;
    this.libroDelMenu = libro;
  }

  cerrarMenu(): void {
    this.eventoMenu = undefined;
    this.libroDelMenu = null;
  }

  async usarMenu(libro: LibroFavorito, accion: 'ficha' | 'descarga' | 'quitar', evento: Event): Promise<void> {
    evento.stopPropagation();
    await this.menu()?.dismiss();
    if (accion === 'ficha') this.alternarFicha(libro, evento);
    else if (accion === 'descarga') await this.cambiarDescarga(libro, evento);
    else await this.eliminarFavorito(libro, evento);
  }

  abrirLibro(id: string, evento: MouseEvent): void {
    if (evento.detail !== 0 && this.gestoPortada) return;
    void this.router.navigate(['/lectura', id], { queryParams: { desde: 'favoritos' } });
  }

  edicion(libro: LibroFavorito): string | undefined {
    const id = this.biblioteca.resolverLibroId(libro);
    return id && EDICIONES[id] ? id : undefined;
  }

  ngOnDestroy(): void {
    this.suscripcion?.unsubscribe();
  }

  async cargarFavoritos(): Promise<void> {
    if (this.ocupado) {
      return;
    }

    this.cargandoFavoritos = true;
    this.errorCarga = '';
    this.changeDetector.markForCheck();

    try {
      await this.biblioteca.recargar();
    } catch (error) {
      this.errorCarga = this.mensajeError(
        error,
        'No se pudieron cargar tus favoritos. Inténtalo de nuevo.'
      );
    } finally {
      this.cargandoFavoritos = this.biblioteca.estadoActual.cargando;
      this.changeDetector.markForCheck();
    }
  }

  claveFavorito(libro: FavoritoGuardado): string {
    return this.biblioteca.resolverLibroId(libro) ??
      `${libro.titulo}::${libro.autor}`;
  }

  estaGuardado(libro: FavoritoGuardado): boolean {
    const id = this.biblioteca.resolverLibroId(libro);
    return id !== undefined && this.biblioteca.estaDescargado(id);
  }

  descargaPendiente(libro: FavoritoGuardado): boolean {
    const id = this.biblioteca.resolverLibroId(libro);
    return id !== undefined && this.biblioteca.solicitudPendiente('descargas', id);
  }

  async cambiarDescarga(libro: LibroFavorito, event: Event): Promise<void> {
    event.stopPropagation();

    if (this.ocupado || !this.favoritosCargados || this.descargaPendiente(libro)) {
      return;
    }

    const clave = this.claveFavorito(libro);
    const id = this.biblioteca.resolverLibroId(libro);

    if (!id) {
      this.mensajes[clave] =
        'Este libro no está disponible en el catálogo para guardar una copia.';
      this.changeDetector.markForCheck();
      return;
    }

    const quitar = this.biblioteca.estaDescargado(id);
    this.operandoClave = clave;
    this.accionOffline = quitar ? 'quitar' : 'guardar';
    this.mensajes[clave] = '';
    this.changeDetector.markForCheck();

    try {
      if (quitar) {
        await this.biblioteca.quitarDescarga(id);
        this.mensajes[clave] =
          'Descarga eliminada. El libro sigue en tus favoritos.';
      } else {
        await this.biblioteca.guardarDescarga(id);
      }
    } catch (error) {
      this.mensajes[clave] = this.mensajeError(
        error,
        quitar
          ? 'No se pudo quitar la descarga. Inténtalo de nuevo.'
          : 'No se pudo guardar este libro. Inténtalo de nuevo.'
      );
    } finally {
      this.operandoClave = null;
      this.accionOffline = null;
      this.changeDetector.markForCheck();
    }
  }

  alternarFicha(libro: LibroFavorito, event: Event): void {
    event.stopPropagation();
    const clave = this.claveFavorito(libro);

    if (!this.estaGuardado(libro)) {
      this.fichaAbiertaClave = null;
      return;
    }

    this.fichaAbiertaClave = this.fichaAbiertaClave === clave ? null : clave;
    this.changeDetector.markForCheck();
  }

  fichaVisible(libro: LibroFavorito): Libro | undefined {
    if (this.fichaAbiertaClave !== this.claveFavorito(libro)) {
      return undefined;
    }

    const id = this.biblioteca.resolverLibroId(libro);
    return id ? this.biblioteca.obtenerCopia(id) : undefined;
  }

  async eliminarFavorito(libro: LibroFavorito, event: Event): Promise<void> {
    event.stopPropagation();

    if (this.ocupado || !this.favoritosCargados) {
      return;
    }

    const clave = this.claveFavorito(libro);
    this.eliminandoClave = clave;
    this.mensajes[clave] = '';
    this.changeDetector.markForCheck();

    try {
      await this.biblioteca.quitarFavorito({ ...libro, zoom: 1 });
      this.finalizarZoom();
      delete this.mensajes[clave];
    } catch (error) {
      this.mensajes[clave] = this.mensajeError(
        error,
        'No se pudo eliminar el favorito. Inténtalo de nuevo.'
      );
    } finally {
      this.eliminandoClave = null;
      this.changeDetector.markForCheck();
    }
  }

  iniciarZoom(event: TouchEvent, libro: LibroFavorito): void {
    const dedo = event.touches.item(0);
    if (event.touches.length === 1 && dedo) {
      this.origenPortada = { x: dedo.clientX, y: dedo.clientY };
      this.gestoPortada = false;
    } else if (event.touches.length > 1) {
      this.gestoPortada = true;
    }

    if (event.touches.length !== 2 || this.ocupado) {
      return;
    }

    if (this.libroEnZoom && this.libroEnZoom !== libro) {
      this.finalizarZoom();
    }

    this.distanciaInicial = this.calcularDistancia(event);
    this.zoomInicial = libro.zoom;
    this.libroEnZoom = libro;
  }

  actualizarZoom(event: TouchEvent, libro: LibroFavorito): void {
    const dedo = event.touches.item(0);
    if (dedo && this.origenPortada && Math.hypot(dedo.clientX - this.origenPortada.x, dedo.clientY - this.origenPortada.y) > 12) {
      this.gestoPortada = true;
    }

    if (
      event.touches.length === 2 &&
      this.distanciaInicial > 0 &&
      this.libroEnZoom === libro
    ) {
      const distanciaActual = this.calcularDistancia(event);
      const nuevoZoom =
        this.zoomInicial * (distanciaActual / this.distanciaInicial);

      libro.zoom = Math.min(2.5, Math.max(1, nuevoZoom));
    }
  }

  finalizarZoom(): void {
    if (this.libroEnZoom) {
      this.libroEnZoom.zoom = 1;
    }

    this.distanciaInicial = 0;
    this.zoomInicial = 1;
    this.libroEnZoom = null;
  }

  private calcularDistancia(event: TouchEvent): number {
    const primerDedo = event.touches[0];
    const segundoDedo = event.touches[1];
    const diferenciaX = segundoDedo.clientX - primerDedo.clientX;
    const diferenciaY = segundoDedo.clientY - primerDedo.clientY;

    return Math.sqrt(
      diferenciaX * diferenciaX + diferenciaY * diferenciaY
    );
  }

  private mensajeError(error: unknown, alternativa: string): string {
    return error instanceof Error ? error.message : alternativa;
  }
}
