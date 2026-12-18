import { Injectable, OnDestroy } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import type {
  EstadoSincronizacion,
  OperacionSincronizacion
} from '../models/sincronizacion.model';
import { NetworkService } from './network.service';
import type { PrestamoGuardado } from '../models/biblioteca-personal.model';
import { SesionService } from './sesion.service';
import { OfflineStorageService } from './offline-storage.service';

@Injectable({ providedIn: 'root' })
export class SincronizacionService implements OnDestroy {
  private readonly url = 'http://10.0.2.2:8787/api/sincronizacion';
  private readonly plataformaCompatible = Capacitor.getPlatform() === 'android';
  private readonly estadoSubject = new BehaviorSubject<EstadoSincronizacion>({
    conectado: false,
    pendientes: 0,
    confirmadas: 0,
    confirmadasEnSesion: 0,
    sincronizando: false,
    error: ''
  });
  readonly estado$ = this.estadoSubject.asObservable();

  private readonly suscripciones = new Subscription();
  private iniciado = false;
  private registroCargado = false;
  private cargando = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly networkService: NetworkService,
    private readonly offlineStorage: OfflineStorageService,
    private readonly sesion: SesionService
  ) {}

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;

    this.suscripciones.add(
      this.offlineStorage.resumenSincronizacion$.subscribe(resumen => {
        this.publicar(resumen);
        this.intentarSincronizar();
      })
    );

    this.suscripciones.add(
      this.networkService.estado$.subscribe(estado => {
        const cambio = this.estadoSubject.value.conectado !== estado.connected;
        this.publicar({ conectado: estado.connected });

        if (cambio) {
          this.cancelarReintento();
          if (!this.registroCargado) void this.cargarRegistro();
        }
        if (estado.connected) this.intentarSincronizar();
      })
    );

    void this.cargarRegistro();
  }

  private async cargarRegistro(): Promise<void> {
    if (!this.iniciado || this.cargando || this.registroCargado) return;
    this.cargando = true;
    try {
      await this.offlineStorage.inicializarSincronizacion();
      this.registroCargado = true;
      this.publicar({ error: '' });
    } catch (error) {
      console.error('No se pudo cargar la cola de sincronización:', error);
      this.publicar({ error: 'No se pudo leer el almacenamiento. Se volverá a intentar.' });
    } finally {
      this.cargando = false;
      if (this.registroCargado) {
        this.intentarSincronizar();
      } else {
        this.programarReintento();
      }
    }
  }

  private intentarSincronizar(): void {
    const estado = this.estadoSubject.value;
    if (!this.iniciado || !this.registroCargado || !estado.conectado ||
        estado.sincronizando || estado.pendientes === 0 || this.temporizador !== null) return;

    void this.sincronizar();
  }

  private async sincronizar(): Promise<void> {
    this.publicar({ sincronizando: true, error: '' });
    let fallo = false;
    let pendientesSinServidor = false;

    try {
      while (this.iniciado && this.estadoSubject.value.conectado) {
        const lector = this.sesion.identificado();
        const emulador = this.plataformaCompatible && /sdk_gphone|Android SDK built for/i.test(navigator.userAgent);
        const apiLocal = this.plataformaCompatible && (emulador || !lector);
        const nube = lector ? await this.offlineStorage.obtenerOperacionPendiente(['favoritos', 'prestamos']) : null;
        const operacion = nube ?? (apiLocal ? await this.offlineStorage.obtenerOperacionPendiente() : null);
        if (!this.estadoSubject.value.conectado || !this.iniciado) break;
        if (!operacion) {
          pendientesSinServidor = this.estadoSubject.value.pendientes > 0;
          if (pendientesSinServidor) this.publicar({ error: 'Los favoritos y préstamos usan Supabase. Las fichas pendientes todavía requieren la API de pruebas.' });
          break;
        }

        const recibidoEn = nube
          ? (nube.tipo === 'favoritos' ? await this.enviarFavorito(nube) : await this.enviarPrestamo(nube))
          : await this.enviar(operacion);
        await this.offlineStorage.confirmarOperacion(operacion.id, recibidoEn);
        this.publicar({ confirmadasEnSesion: this.estadoSubject.value.confirmadasEnSesion + 1 });
      }
    } catch (error) {
      fallo = true;
      console.error('Sincronización pendiente:', error);
      this.publicar({ error: 'No se obtuvo confirmación de la API. Se reintentará automáticamente.' });
    } finally {
      this.publicar({ sincronizando: false });
      if (fallo) {
        if (this.estadoSubject.value.conectado) this.programarReintento();
      } else if (!pendientesSinServidor) {
        this.intentarSincronizar();
      }
    }
  }

  private async enviarFavorito(operacion: OperacionSincronizacion): Promise<string> {
    if (operacion.accion !== 'agregar' && operacion.accion !== 'quitar') throw new Error('Acción de favorito no válida.');
    if (operacion.accion === 'quitar') {
      return this.sesion.confirmarFavorito({ id: operacion.id, accion: 'quitar', libroId: operacion.libroIdObjetivo });
    }
    const solicitud = operacion.solicitud;
    if (!solicitud) throw new Error('La solicitud de favorito no tiene un libro.');
    return this.sesion.confirmarFavorito({
      id: operacion.id,
      accion: 'agregar',
      libroId: solicitud.libroId,
      titulo: solicitud.dato.titulo,
      autor: solicitud.dato.autor
    });
  }

  private async enviarPrestamo(operacion: OperacionSincronizacion): Promise<string> {
    const { accion } = operacion;
    if (accion !== 'registrar' && accion !== 'devolver') throw new Error('Acción de préstamo no válida.');
    let prestamo = operacion.solicitud?.dato as PrestamoGuardado | undefined;
    if (accion === 'devolver') {
      const devueltos = (operacion.datos as PrestamoGuardado[]).filter(item => item.estado === 'Devuelto');
      prestamo = operacion.libroIdObjetivo
        ? devueltos.find(item => item.id === operacion.libroIdObjetivo)
        : devueltos.sort((a, b) => (b.fechaDevolucion ?? '').localeCompare(a.fechaDevolucion ?? ''))[0];
    }
    if (!prestamo?.id) throw new Error('La solicitud de préstamo no tiene un registro.');
    return this.sesion.confirmarPrestamo(operacion.id, accion, prestamo);
  }

  private async enviar(operacion: OperacionSincronizacion): Promise<string> {
    const respuesta = await CapacitorHttp.post({
      url: this.url,
      headers: { 'Content-Type': 'application/json' },
      data: {
        id: operacion.id,
        tipo: operacion.tipo,
        accion: operacion.accion,
        fecha: operacion.fecha,
        datos: operacion.datos
      },
      connectTimeout: 5000,
      readTimeout: 8000,
      disableRedirects: true,
      responseType: 'json'
    });

    const dato = respuesta.data;
    if (respuesta.status < 200 || respuesta.status >= 300 ||
        !dato || dato.confirmado !== true || dato.id !== operacion.id ||
        typeof dato.recibidoEn !== 'string' || !Number.isFinite(Date.parse(dato.recibidoEn))) {
      throw new Error(`Respuesta no confirmada de la API (${respuesta.status}).`);
    }

    return dato.recibidoEn;
  }

  private programarReintento(): void {
    if (!this.iniciado || this.temporizador !== null) return;
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      if (!this.registroCargado) {
        void this.cargarRegistro();
      } else {
        this.intentarSincronizar();
      }
    }, 10000);
  }

  private cancelarReintento(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }

  private publicar(cambios: Partial<EstadoSincronizacion>): void {
    this.estadoSubject.next({ ...this.estadoSubject.value, ...cambios });
  }

  ngOnDestroy(): void {
    this.iniciado = false;
    this.cancelarReintento();
    this.suscripciones.unsubscribe();
  }
}
