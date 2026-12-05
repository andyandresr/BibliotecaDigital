import { Injectable, OnDestroy } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import type {
  EstadoSincronizacion,
  OperacionSincronizacion
} from '../models/sincronizacion.model';
import { NetworkService } from './network.service';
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
    private readonly offlineStorage: OfflineStorageService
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

    if (!this.plataformaCompatible) {
      this.publicar({ error: 'La API de pruebas está configurada para el emulador Android.' });
      return;
    }

    void this.sincronizar();
  }

  private async sincronizar(): Promise<void> {
    this.publicar({ sincronizando: true, error: '' });
    let fallo = false;

    try {
      while (this.iniciado && this.estadoSubject.value.conectado) {
        const operacion = await this.offlineStorage.obtenerOperacionPendiente();
        if (!operacion || !this.estadoSubject.value.conectado || !this.iniciado) break;

        const recibidoEn = await this.enviar(operacion);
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
      } else {
        this.intentarSincronizar();
      }
    }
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
