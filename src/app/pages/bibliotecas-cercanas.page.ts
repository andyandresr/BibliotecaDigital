import { AfterViewInit, Component, ElementRef, HostListener, NgZone, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Geolocation, type Position } from '@capacitor/geolocation';
import { Motion } from '@capacitor/motion';
import { circle, circleMarker, map, tileLayer, type Circle, type CircleMarker, type Map } from 'leaflet';
import { medirZona, type Punto } from '../core/services/zona-biblioteca';
import { esEmuladorAndroid, TeselasEmulador } from './teselas-emulador';

type PermisoSensor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };

const referencia: Punto = { lat: 18.4861, lng: -69.9312 };
const opciones = { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 };

@Component({
  selector: 'app-bibliotecas-cercanas',
  standalone: true,
  imports: [IonButton, IonContent, RouterLink],
  templateUrl: './bibliotecas-cercanas.page.html',
  styleUrl: './bibliotecas-cercanas.page.scss'
})
export class BibliotecasCercanasPage implements AfterViewInit, OnDestroy {
  private readonly zonaAngular = inject(NgZone);
  private readonly mapaElemento = viewChild.required<ElementRef<HTMLDivElement>>('mapa');
  private mapa?: Map;
  private circuloZona?: Circle;
  private circuloPrecision?: Circle;
  private marcador?: CircleMarker;
  private resize?: ResizeObserver;
  private watchId?: string;
  private ciclo = 0;
  private cicloSensor = 0;
  private sensor?: PluginListenerHandle;
  private ultimoGesto = 0;
  private ultimoDatoSensor = 0;
  private temporizadorSensor?: ReturnType<typeof setTimeout>;

  readonly enEmulador = Capacitor.getPlatform() === 'android' && esEmuladorAndroid();
  readonly centro = signal<Punto>(referencia);
  readonly radio = signal(500);
  readonly posicion = signal<Position | null>(null);
  readonly rastreando = signal(false);
  readonly buscando = signal(false);
  readonly actualizaciones = signal(0);
  readonly error = signal('');
  readonly errorMapa = signal(false);
  readonly eventoZona = signal('');
  readonly sensorActivo = signal(false);
  readonly sensorMensaje = signal('');
  readonly ejes = signal<{ x: number; y: number; z: number } | null>(null);
  readonly zona = computed(() => {
    const posicion = this.posicion();
    return posicion ? medirZona({ lat: posicion.coords.latitude, lng: posicion.coords.longitude }, this.centro(), this.radio()) : null;
  });

  ngAfterViewInit(): void {
    const elemento = this.mapaElemento().nativeElement;
    this.zonaAngular.runOutsideAngular(() => {
      const mapa = map(elemento, { scrollWheelZoom: false }).setView([referencia.lat, referencia.lng], 14);
      this.mapa = mapa;
      this.cargarCalles(mapa);
      this.circuloZona = circle([referencia.lat, referencia.lng], { radius: this.radio(), color: '#236f6d', fillOpacity: 0.15 })
        .addTo(mapa).bindTooltip('Zona de demostración');
      mapa.on('click', ({ latlng }) => {
        this.centro.set({ lat: latlng.lat, lng: latlng.lng });
        this.actualizarZona();
      });
      this.resize = new ResizeObserver(() => mapa.invalidateSize({ pan: false }));
      this.resize.observe(elemento);
    });
  }

  ionViewDidEnter(): void {
    this.mapa?.invalidateSize({ pan: false });
  }

  ionViewWillLeave(): void {
    void this.detener();
    void this.detenerSensor();
  }

  @HostListener('document:visibilitychange')
  alCambiarVisibilidad(): void {
    if (document.hidden) {
      this.ionViewWillLeave();
    }
  }

  ngOnDestroy(): void {
    this.ionViewWillLeave();
    this.resize?.disconnect();
    this.mapa?.remove();
    this.mapa = undefined;
  }

  async obtenerPosicion(): Promise<void> {
    const ciclo = ++this.ciclo;
    this.buscando.set(true);
    this.error.set('');
    try {
      await this.verificarPermiso();
      if (ciclo !== this.ciclo) return;
      let posicion: Position;
      try {
        posicion = await Geolocation.getCurrentPosition(opciones);
      } catch (error) {
        if (ciclo !== this.ciclo || this.errorDetieneRastreo(error)) throw error;
        posicion = await Geolocation.getCurrentPosition({ ...opciones, enableHighAccuracy: false, timeout: 8000 });
      }
      if (ciclo === this.ciclo) this.recibir(posicion, true);
    } catch (error) {
      if (ciclo === this.ciclo) this.error.set(this.mensajeError(error));
    } finally {
      if (ciclo === this.ciclo) this.buscando.set(false);
    }
  }

  async iniciar(): Promise<void> {
    const ciclo = ++this.ciclo;
    this.rastreando.set(true);
    this.actualizaciones.set(0);
    this.eventoZona.set('');
    this.error.set('');
    try {
      await this.verificarPermiso();
      if (ciclo !== this.ciclo) return;
      const id = await Geolocation.watchPosition({ ...opciones, interval: 2500, minimumUpdateInterval: 1000 }, (posicion, error) => {
        if (ciclo !== this.ciclo) return;
        if (error) {
          this.error.set(this.mensajeError(error));
          if (Capacitor.isNativePlatform() || this.errorDetieneRastreo(error)) void this.detener();
        } else if (posicion) {
          const primera = this.actualizaciones() === 0;
          this.actualizaciones.update(valor => valor + 1);
          this.recibir(posicion, primera);
        }
      });
      if (ciclo === this.ciclo) this.watchId = id;
      else await Geolocation.clearWatch({ id }).catch(() => undefined);
    } catch (error) {
      if (ciclo === this.ciclo) {
        this.error.set(this.mensajeError(error));
        this.rastreando.set(false);
      }
    }
  }

  async detener(): Promise<void> {
    this.ciclo++;
    const id = this.watchId;
    this.watchId = undefined;
    this.rastreando.set(false);
    this.buscando.set(false);
    if (id !== undefined) await Geolocation.clearWatch({ id }).catch(() => undefined);
  }

  cambiarRadio(valor: string): void {
    const radio = Number(valor);
    if (!Number.isFinite(radio) || radio < 100 || radio > 2000) return;
    this.radio.set(radio);
    this.actualizarZona();
  }

  restaurarZona(): void {
    this.centro.set(referencia);
    this.radio.set(500);
    this.actualizarZona();
    const posicion = this.posicion();
    if (posicion) this.mapa?.fitBounds(this.circuloZona!.getBounds().extend([posicion.coords.latitude, posicion.coords.longitude]), { padding: [18, 18], maxZoom: 16 });
    else this.mapa?.setView([referencia.lat, referencia.lng], 14);
  }

  centrar(): void {
    const posicion = this.posicion();
    if (posicion) this.mapa?.setView([posicion.coords.latitude, posicion.coords.longitude], Math.max(15, this.mapa?.getZoom() ?? 15));
  }

  async iniciarSensor(): Promise<void> {
    const ciclo = ++this.cicloSensor;
    this.sensorActivo.set(true);
    this.ejes.set(null);
    this.sensorMensaje.set('Esperando datos del acelerómetro.');
    try {
      const evento = window.DeviceMotionEvent as PermisoSensor | undefined;
      if (evento?.requestPermission && await evento.requestPermission() !== 'granted') {
        throw new Error('Permiso del sensor denegado.');
      }
      if (ciclo !== this.cicloSensor) return;
      this.ultimoDatoSensor = 0;
      this.ultimoGesto = 0;
      this.temporizadorSensor = setTimeout(() => {
        if (ciclo !== this.cicloSensor || this.ejes()) return;
        this.sensorMensaje.set('No se recibieron datos. Comprueba el sensor en un teléfono compatible.');
        void this.detenerSensor(true);
      }, 4500);
      const sensor = await Motion.addListener('accel', evento => {
        if (ciclo !== this.cicloSensor) return;
        const ejes = evento.accelerationIncludingGravity ?? evento.acceleration;
        if (!ejes || ![ejes.x, ejes.y, ejes.z].every(Number.isFinite)) return;
        const ahora = Date.now();
        if (ahora - this.ultimoDatoSensor >= 120) {
          if (!this.ejes()) this.sensorMensaje.set('Acelerómetro activo. Sacude el teléfono para centrar el mapa.');
          this.ultimoDatoSensor = ahora;
          this.ejes.set(ejes);
        }
        if (Math.hypot(ejes.x, ejes.y, ejes.z) >= 23 && ahora - this.ultimoGesto >= 1100) {
          this.ultimoGesto = ahora;
          if (this.posicion()) {
            this.centrar();
            this.sensorMensaje.set('Sacudida detectada: mapa centrado.');
          } else {
            this.sensorMensaje.set('Sacudida detectada. Obtén tu ubicación para centrar el mapa.');
          }
        }
      });
      if (ciclo === this.cicloSensor) this.sensor = sensor;
      else await sensor.remove();
    } catch (error) {
      if (ciclo !== this.cicloSensor) return;
      this.sensorMensaje.set(error instanceof Error ? error.message : 'No se pudo activar el acelerómetro.');
      await this.detenerSensor(true);
    }
  }

  async detenerSensor(conservarMensaje = false): Promise<void> {
    this.cicloSensor++;
    clearTimeout(this.temporizadorSensor);
    const sensor = this.sensor;
    this.sensor = undefined;
    this.sensorActivo.set(false);
    if (!conservarMensaje) this.sensorMensaje.set('');
    if (sensor) await sensor.remove().catch(() => undefined);
  }

  private cargarCalles(mapa: Map): void {
    const opcionesMapa = {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    };
    const directa = tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', opcionesMapa);
    let usandoApoyo = false;
    directa.on('tileerror', () => {
      if (usandoApoyo) return;
      if (this.enEmulador) {
        usandoApoyo = true;
        queueMicrotask(() => {
          if (this.mapa !== mapa || !mapa.hasLayer(directa)) return;
          directa.remove();
          const apoyo = new TeselasEmulador(opcionesMapa);
          apoyo.on('tileerror', () => this.errorMapa.set(true));
          apoyo.on('tileload', () => this.errorMapa.set(false));
          apoyo.addTo(mapa);
        });
      } else {
        this.errorMapa.set(true);
      }
    });
    directa.on('tileload', () => this.errorMapa.set(false));
    directa.addTo(mapa);
  }

  private async verificarPermiso(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const estado = await Geolocation.checkPermissions();
    if (estado.location === 'granted' || estado.coarseLocation === 'granted') return;
    if (estado.location === 'denied' && estado.coarseLocation === 'denied') throw { code: 'PERMISO' };
    const solicitud = await Geolocation.requestPermissions();
    if (solicitud.location !== 'granted' && solicitud.coarseLocation !== 'granted') throw { code: 'PERMISO' };
  }

  private recibir(posicion: Position, centrar: boolean): void {
    const antes = this.zona()?.dentro;
    this.posicion.set(posicion);
    this.error.set('');
    const despues = this.zona()?.dentro;
    if (this.rastreando() && antes !== undefined && antes !== despues) {
      this.eventoZona.set(despues ? 'Entraste en la zona.' : 'Saliste de la zona.');
    }
    const coords: [number, number] = [posicion.coords.latitude, posicion.coords.longitude];
    if (this.mapa) {
      if (!this.marcador) {
        this.circuloPrecision = circle(coords, { radius: posicion.coords.accuracy, color: '#2563b9', weight: 1, fillOpacity: 0.10, interactive: false }).addTo(this.mapa);
        this.marcador = circleMarker(coords, { radius: 9, color: '#ffffff', weight: 3, fillColor: '#246fd1', fillOpacity: 1 })
          .addTo(this.mapa).bindTooltip('Mi ubicación');
      } else {
        this.marcador.setLatLng(coords);
        this.circuloPrecision?.setLatLng(coords).setRadius(posicion.coords.accuracy);
      }
      if (centrar) this.centrar();
    }
  }

  private actualizarZona(): void {
    const { lat, lng } = this.centro();
    this.circuloZona?.setLatLng([lat, lng]).setRadius(this.radio());
    this.eventoZona.set('');
  }

  private errorDetieneRastreo(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const detalle = error as { code?: string | number; message?: string };
    return detalle.code === 1 || detalle.code === 'OS-PLUG-GLOC-0003' ||
      detalle.code === 'OS-PLUG-GLOC-0007' ||
      /location services.*disabled|gps.*disabled/i.test(detalle.message ?? '');
  }

  private mensajeError(error: unknown): string {
    const detalle = typeof error === 'object' && error !== null ? error as { code?: string | number; message?: string } : {};
    const codigo = detalle.code;
    if (codigo === 'PERMISO' || codigo === 1 || codigo === 'OS-PLUG-GLOC-0003') {
      return 'Permiso de ubicación denegado. Actívalo en Ajustes → Aplicaciones → BookShelf → Permisos.';
    }
    if (codigo === 'OS-PLUG-GLOC-0007' || /location services.*disabled|gps.*disabled/i.test(detalle.message ?? '')) {
      return 'La ubicación del dispositivo está desactivada. Enciéndela en Ajustes y vuelve a intentarlo.';
    }
    if (codigo === 3 || codigo === 'OS-PLUG-GLOC-0010' || codigo === 2 || codigo === 'OS-PLUG-GLOC-0002') {
      return 'No se pudo obtener la ubicación. Comprueba la señal GPS o inténtalo en un lugar abierto.';
    }
    return 'La ubicación no está disponible. Revisa el permiso y el servicio de ubicación e inténtalo otra vez.';
  }
}
