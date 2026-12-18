import { ChangeDetectorRef, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import {
  IonContent,
  IonChip,
  IonCard,
  IonCardContent,
  IonButton,
  AlertController
} from '@ionic/angular';
import type { Libro } from '../../core/models/libro.model';
import { LibroService } from '../../core/services/libro.service';
import { LecturaEpubService } from '../../core/services/lectura-epub.service';
import { nombreDeCuenta, nombreDePerfilLocal } from '../../core/services/nombre-perfil';
import { SesionService } from '../../core/services/sesion.service';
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
    IonContent,
    IonChip,
    IonCard,
    IonCardContent,
    IonButton,
    RouterLink
  ]
})
export class InicioPage implements OnDestroy {
  readonly sesion = inject(SesionService);
  private readonly revisionSaludo = signal(0);
  readonly nombreSaludo = computed(() => {
    this.revisionSaludo();
    const usuario = this.sesion.usuario();
    if (!usuario) return 'lector';
    const nombre = nombreDePerfilLocal(usuario.id) || nombreDeCuenta(usuario.user_metadata);
    return nombre.split(/\s+/, 1)[0];
  });
  private readonly router = inject(Router);
  private readonly lectura = inject(LecturaEpubService);
  private readonly revisionLecturas = signal(0);
  readonly continuar = computed(() => {
    this.revisionLecturas();
    return this.libros.flatMap(libro => {
      const avance = this.lectura.resumenLectura(libro.id);
      return avance ? [{ libro, ...avance }] : [];
    }).sort((a, b) => b.fecha - a.fecha);
  });
  readonly estadoConexion$ = this.networkService.estado$;
  readonly estadoSincronizacion$ = this.sincronizacionService.estado$;
  readonly confirmacionesRecientes$ = this.avisoSincronizacionInicio.confirmacionesRecientes$;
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
  }

  get librosFiltrados(): Libro[] {
    return this.categoriaSeleccionada === 'Todos'
      ? this.libros
      : this.libros.filter(libro => libro.categoria === this.categoriaSeleccionada);
  }

  get tituloLista(): string {
    return this.categoriaSeleccionada === 'Todos'
      ? 'Todos los libros'
      : this.categorias.find(item => item.valor === this.categoriaSeleccionada)
          ?.etiqueta ?? 'Libros';
  }

  seleccionarCategoria(categoria: string, event?: Event): void {
    event?.preventDefault();

    if (!this.categorias.some(item => item.valor === categoria)) {
      return;
    }

    this.categoriaSeleccionada = categoria;
    this.cerrarMenu();
  }

  abrirLibro(id: string): void {
    if (this.menuAbiertoPara === id) return;
    this.cerrarMenu();
    void this.router.navigate(['/lectura', id], { queryParams: { desde: 'inicio' } });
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

  ionViewWillEnter(): void {
    this.revisionSaludo.update(valor => valor + 1);
    this.revisionLecturas.update(valor => valor + 1);
  }

  ionViewWillLeave(): void {
    this.cerrarMenu();
  }

  ngOnDestroy(): void {
    this.cancelarLongPress();
    this.menuAbiertoPara = null;
  }

}
