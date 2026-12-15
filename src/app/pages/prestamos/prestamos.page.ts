import { RouterLink } from '@angular/router';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonList,


  IonRefresher,
  IonRefresherContent,
  IonBadge,
  IonButton,
  IonSpinner
} from '@ionic/angular';
import { Subscription } from 'rxjs';

import { PrestamoGuardado } from '../../core/models/biblioteca-personal.model';
import { EDICIONES } from '../../core/services/lectura-epub.service';
import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';

@Component({
  selector: 'app-prestamos',
  standalone: true,
  templateUrl: './prestamos.page.html',
  styleUrls: ['./prestamos.page.scss'],
  imports: [
    RouterLink,
    DatePipe,
    NgTemplateOutlet,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,


    IonRefresher,
    IonRefresherContent,
    IonBadge,
    IonButton,
    IonSpinner
  ],
})
export class PrestamosPage implements OnInit, OnDestroy {

  prestamos: PrestamoGuardado[] = [];
  cargando = true;
  cargado = false;
  actualizando = false;
  errorCarga = '';
  errorOperacion = '';
  mensajeOperacion = '';
  devolviendoId: string | null = null;
  ultimaActualizacion: Date | null = null;

  private suscripcion: Subscription | null = null;
  private destruido = false;

  constructor(
    private readonly biblioteca: BibliotecaPersonalService,
    private readonly changeDetector: ChangeDetectorRef
  ) {}

  edicion(prestamo: PrestamoGuardado): string | undefined {
    const id = this.biblioteca.resolverLibroId(prestamo);
    return id && EDICIONES[id] ? id : undefined;
  }

  get prestamosActivos(): PrestamoGuardado[] {
    return this.prestamos.filter(prestamo =>
      this.biblioteca.esPrestamoActivo(prestamo)
    );
  }

  get historialPrestamos(): PrestamoGuardado[] {
    return this.prestamos.filter(prestamo =>
      !this.biblioteca.esPrestamoActivo(prestamo)
    );
  }

  get ocupado(): boolean {
    return this.cargando || this.actualizando || this.devolviendoId !== null;
  }

  async ngOnInit(): Promise<void> {
    this.suscripcion = this.biblioteca.estado$.subscribe(estado => {
      this.prestamos = estado.prestamos;
      this.cargando = estado.cargando;
      this.cargado = estado.cargado;
      this.errorCarga = estado.error;

      if (estado.cargado && !estado.cargando && !estado.error) {
        this.ultimaActualizacion = new Date();
      }

      this.actualizarVista();
    });

    try {
      await this.biblioteca.inicializar();
    } catch (error) {
      console.error('Error al cargar los préstamos:', error);
      this.cargando = false;
      this.errorCarga =
        'No se pudieron cargar tus préstamos. Inténtalo de nuevo.';
    } finally {
      this.actualizarVista();
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.suscripcion?.unsubscribe();
  }

  async recargarPrestamos(): Promise<void> {
    if (this.ocupado) {
      return;
    }

    this.actualizando = true;
    this.errorOperacion = '';
    this.mensajeOperacion = '';
    this.actualizarVista();

    try {
      await this.biblioteca.recargar();
    } catch (error) {
      console.error('Error al actualizar los préstamos:', error);
      this.errorOperacion =
        'No se pudieron actualizar tus préstamos. Inténtalo de nuevo.';
    } finally {
      this.actualizando = false;
      this.actualizarVista();
    }
  }

  async actualizarPrestamos(event: CustomEvent): Promise<void> {
    const refresher = event.target as HTMLIonRefresherElement;

    try {
      await this.recargarPrestamos();
    } finally {
      await refresher.complete();
    }
  }

  async devolverPrestamo(
    prestamo: PrestamoGuardado,
    event: Event
  ): Promise<void> {
    event.stopPropagation();

    if (
      this.ocupado ||
      !this.cargado ||
      !this.biblioteca.esPrestamoActivo(prestamo)
    ) {
      return;
    }

    this.devolviendoId = prestamo.id;
    this.errorOperacion = '';
    this.mensajeOperacion = '';
    this.actualizarVista();

    try {
      await this.biblioteca.devolverPrestamo(prestamo.id);
      this.mensajeOperacion =
        `Devolución registrada: ${prestamo.titulo}.`;
    } catch (error) {
      console.error('Error al devolver el libro:', error);
      this.errorOperacion =
        'No se pudo registrar la devolución. Inténtalo de nuevo.';
    } finally {
      this.devolviendoId = null;
      this.actualizarVista();
    }
  }

  private actualizarVista(): void {
    if (!this.destruido) {
      this.changeDetector.markForCheck();
    }
  }
}
