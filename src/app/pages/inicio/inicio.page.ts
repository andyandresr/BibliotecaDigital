import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonSearchbar,
  IonChip,
  IonCard,
  IonCardContent,
  IonButton,
  IonIcon,
  AlertController
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { notificationsOutline } from 'ionicons/icons';
import type { Libro } from '../../core/models/libro.model';
import { LibroService } from '../../core/services/libro.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { NetworkService } from '../../core/services/network.service';
import { AvisoSincronizacionInicioService } from './aviso-sincronizacion-inicio.service';

@Component({
  selector: 'app-inicio',
  standalone: true,
  templateUrl: './inicio.page.html',
  styleUrls: ['./inicio.page.scss'],
  imports: [
    AsyncPipe,
    FormsModule,
    IonContent,
    IonSearchbar,
    IonChip,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon,
    RouterLink
  ]
})
export class InicioPage implements OnDestroy {
  readonly estadoConexion$ = this.networkService.estado$;
  readonly estadoSincronizacion$ = this.sincronizacionService.estado$;
  readonly confirmacionesRecientes$ = this.avisoSincronizacionInicio.confirmacionesRecientes$;
  termino = '';
  categoriaSeleccionada = 'Todos';
  menuAbiertoPara: string | null = null;
  readonly libros: Libro[];
  readonly categorias = [
    { valor: 'Todos', etiqueta: 'Todos' },
    { valor: 'Novela', etiqueta: 'Novelas' },
    { valor: 'Educación', etiqueta: 'Educación' },
    { valor: 'Ciencia', etiqueta: 'Ciencia' },
    { valor: 'Historia', etiqueta: 'Historia' }
  ];

  private temporizadorLongPress: ReturnType<typeof setTimeout> | null = null;
  private posicionInicialX = 0;
  private posicionInicialY = 0;

  constructor(
    private readonly alertController: AlertController,
    private readonly libroService: LibroService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly networkService: NetworkService,
    private readonly sincronizacionService: SincronizacionService,
    private readonly avisoSincronizacionInicio: AvisoSincronizacionInicioService
  ) {
    this.libros = this.libroService.obtenerLibros();
    addIcons({ notificationsOutline });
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

      return coincideBusqueda && coincideCategoria;
    });
  }

  get tituloLista(): string {
    if (this.termino.trim()) {
      return 'Resultados de búsqueda';
    }

    return this.categoriaSeleccionada === 'Todos'
      ? 'Todos los libros'
      : this.categorias.find(item => item.valor === this.categoriaSeleccionada)
          ?.etiqueta ?? 'Libros';
  }

  actualizarBusqueda(valor: string | null | undefined): void {
    this.termino = valor ?? '';
    this.cerrarMenu();
  }

  seleccionarCategoria(categoria: string, event?: Event): void {
    event?.preventDefault();

    if (!this.categorias.some(item => item.valor === categoria)) {
      return;
    }

    this.categoriaSeleccionada = categoria;
    this.cerrarMenu();
  }

  iniciarLongPress(event: TouchEvent | MouseEvent, libroId: string): void {
    this.cerrarMenu();

    if ('touches' in event) {
      if (event.touches.length !== 1) {
        return;
      }

      this.posicionInicialX = event.touches[0].clientX;
      this.posicionInicialY = event.touches[0].clientY;
    } else {
      if (event.button !== 0) {
        return;
      }

      this.posicionInicialX = event.clientX;
      this.posicionInicialY = event.clientY;
    }

    this.temporizadorLongPress = setTimeout(() => {
      this.menuAbiertoPara = libroId;
      this.temporizadorLongPress = null;
      this.changeDetector.markForCheck();
    }, 550);
  }

  cancelarPorMovimiento(event: TouchEvent | MouseEvent): void {
    let x: number;
    let y: number;

    if ('touches' in event) {
      if (event.touches.length !== 1) {
        this.cancelarLongPress();
        return;
      }

      x = event.touches[0].clientX;
      y = event.touches[0].clientY;
    } else {
      x = event.clientX;
      y = event.clientY;
    }

    if (
      Math.abs(x - this.posicionInicialX) > 10 ||
      Math.abs(y - this.posicionInicialY) > 10
    ) {
      this.cancelarLongPress();
    }
  }

  cancelarLongPress(): void {
    if (this.temporizadorLongPress !== null) {
      clearTimeout(this.temporizadorLongPress);
      this.temporizadorLongPress = null;
    }
  }

  cerrarMenu(): void {
    this.cancelarLongPress();
    this.menuAbiertoPara = null;
    this.changeDetector.markForCheck();
  }

  abrirMenuConTeclado(event: Event, libroId: string): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    event.preventDefault();
    this.cancelarLongPress();
    this.menuAbiertoPara = libroId;
    this.changeDetector.markForCheck();
  }

  async verDetalles(titulo: string, autor: string, categoria: string): Promise<void> {
    this.cerrarMenu();

    const alerta = await this.alertController.create({
      header: titulo,
      subHeader: autor,
      message: `Categoría: ${categoria}`,
      buttons: ['Cerrar']
    });

    await alerta.present();
  }

  ionViewWillLeave(): void {
    this.cerrarMenu();
  }

  ngOnDestroy(): void {
    this.cancelarLongPress();
    this.menuAbiertoPara = null;
  }

  private normalizarTexto(valor: string): string {
    return valor.trim().toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
