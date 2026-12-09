import { Component, computed, inject, signal } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import type { PluginListenerHandle } from '@capacitor/core';
import { LibrosDirectosService } from '../../core/services/libros-directos.service';
import type { EquipoDirecto, LibroLocal, OfertaLibro } from '../../core/services/libros-directos.service';

type Modo = 'importar' | 'buscar' | 'enviar' | 'recibir';

@Component({
  selector: 'app-compartir',
  standalone: true,
  imports: [IonContent, IonButton, RouterLink],
  templateUrl: './compartir.page.html',
  styleUrls: ['./compartir.page.scss'],
})
export class CompartirPage implements OnDestroy {
  readonly libros = inject(LibrosDirectosService);
  readonly biblioteca = signal<LibroLocal[]>([]);
  readonly elegido = signal<LibroLocal | null>(null);
  readonly eligiendoExportacion = signal(false);
  readonly exportacionAbierta = computed(() => this.eligiendoExportacion() || this.elegido() !== null);
  readonly equipos = signal<EquipoDirecto[]>([]);
  readonly oferta = signal<OfertaLibro | null>(null);
  readonly activa = signal<Modo | null>(null);
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly transferencia = computed(() => this.activa() === 'enviar' || this.activa() === 'recibir');
  private sesion = 0;
  private listener?: PluginListenerHandle;

  async ionViewWillEnter(): Promise<void> {
    if (!this.libros.disponible) return;
    await this.refrescar();
  }

  ionViewWillLeave(): void { this.limpiar(); }
  ngOnDestroy(): void { this.limpiar(); }

  formato(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const formato = new Intl.NumberFormat('es-DO', { maximumFractionDigits: 1 });
    return bytes < 1024 * 1024 ? `${formato.format(bytes / 1024)} KB` : `${formato.format(bytes / (1024 * 1024))} MB`;
  }

  iniciarExportacion(): void {
    if (this.activa()) return;
    if (this.exportacionAbierta()) return;
    this.limpiarExportacion();
    this.mensaje.set('');
    this.error.set('');
    this.eligiendoExportacion.set(true);
  }

  async seleccionarParaExportar(libro: LibroLocal): Promise<void> {
    if (this.activa() || !this.eligiendoExportacion()) return;
    this.eligiendoExportacion.set(false);
    this.elegido.set(libro);
    await this.buscarEquipos();
  }

  async importar(): Promise<void> {
    await this.ejecutar('importar', 'Abriendo el selector de archivos…', async actual => {
      this.limpiarExportacion();
      const nuevo = await this.libros.importar();
      if (!actual()) return;
      if (!nuevo) { this.mensaje.set(''); return; }
      await this.refrescar();
      if (actual()) this.mensaje.set('Libro importado y guardado en Libros locales.');
    });
  }

  async buscarEquipos(): Promise<void> {
    if (!this.elegido()) return;
    await this.ejecutar('buscar', 'Buscando Android cercanos…', async actual => {
      this.equipos.set([]);
      const encontrados = await this.libros.buscar();
      if (!actual()) return;
      this.equipos.set(encontrados);
      this.mensaje.set(encontrados.length ? 'Elige el Android que está listo para recibir.'
        : 'No encontré dispositivos. En el otro Android abre «Recibir libro» y vuelve a buscar.');
    });
  }

  async enviar(equipo: EquipoDirecto): Promise<void> {
    const archivo = this.elegido();
    if (!archivo) return;
    await this.ejecutar('enviar', 'Conectando. El otro Android debe aceptar el libro…', async actual => {
      await this.libros.enviar(archivo.id, equipo.id);
      if (actual()) {
        this.limpiarExportacion();
        this.mensaje.set('Libro enviado. El otro Android confirmó que lo guardó.');
      }
    });
  }

  async recibir(): Promise<void> {
    await this.ejecutar('recibir', 'Esperando conexión', async actual => {
      this.limpiarExportacion();
      const listener = await this.libros.escuchar(oferta => {
        if (actual()) {
          this.oferta.set(oferta);
          this.mensaje.set('Revisa el nombre y el tamaño antes de aceptar.');
        }
      });
      if (!actual()) { await listener.remove(); return; }
      this.listener = listener;
      try {
        const libro = await this.libros.recibir();
        if (!actual()) return;
        await this.refrescar();
        this.mensaje.set(`Libro recibido y guardado: ${libro.nombre}`);
      } finally {
        if (this.listener === listener) {
          this.listener = undefined;
          await listener.remove();
        }
        if (actual()) this.oferta.set(null);
      }
    });
  }

  async responder(aceptar: boolean): Promise<void> {
    const oferta = this.oferta();
    if (!oferta) return;
    try {
      await this.libros.responder(oferta.sesion, aceptar);
      this.oferta.set(null);
      this.mensaje.set(aceptar ? 'Recibiendo libro…' : 'Envío rechazado.');
    } catch (error) {
      this.oferta.set(null);
      this.error.set(this.textoError(error));
    }
  }

  async cancelar(): Promise<void> {
    const requiereCancelar = this.transferencia() || this.elegido() !== null;
    const modo = this.activa();
    const numero = ++this.sesion;
    this.limpiarExportacion();
    this.oferta.set(null);
    this.error.set('');
    if (this.listener) { void this.listener.remove(); this.listener = undefined; }
    try {
      if (requiereCancelar) await this.libros.cancelar();
      if (numero === this.sesion) {
        this.mensaje.set(modo === 'buscar' ? 'Búsqueda cancelada.'
          : modo === 'enviar' || modo === 'recibir' ? 'Transferencia cancelada.' : 'Exportación cancelada.');
      }
    } catch (error) {
      if (numero === this.sesion) { this.mensaje.set(''); this.error.set(this.textoError(error)); }
    } finally {
      if (numero === this.sesion) this.activa.set(null);
    }
  }

  async abrir(libro: LibroLocal): Promise<void> {
    try { await this.libros.abrir(libro.id); }
    catch (error) { this.error.set(this.textoError(error)); }
  }

  async ajustes(): Promise<void> {
    try { await this.libros.ajustes(); }
    catch (error) { this.error.set(this.textoError(error)); }
  }

  private async refrescar(): Promise<void> {
    try { this.biblioteca.set(await this.libros.listar()); }
    catch (error) { this.error.set(this.textoError(error)); }
  }

  private async ejecutar(modo: Modo, aviso: string, tarea: (actual: () => boolean) => Promise<void>): Promise<void> {
    if (this.activa() || !this.libros.disponible) return;
    const numero = ++this.sesion;
    const actual = () => numero === this.sesion;
    this.activa.set(modo);
    this.error.set('');
    this.mensaje.set(aviso);
    try {
      if (modo !== 'importar') await this.libros.preparar();
      if (actual()) await tarea(actual);
    } catch (error) {
      if (actual()) { this.mensaje.set(''); this.error.set(this.textoError(error)); }
    } finally {
      if (actual()) this.activa.set(null);
    }
  }

  private limpiar(): void {
    const pendiente = this.transferencia() || this.elegido() !== null;
    this.sesion++;
    if (this.listener) { void this.listener.remove(); this.listener = undefined; }
    this.activa.set(null);
    this.limpiarExportacion();
    this.oferta.set(null);
    this.error.set('');
    this.mensaje.set('');
    if (pendiente) void this.libros.cancelar().catch(() => undefined);
  }

  private limpiarExportacion(): void {
    this.eligiendoExportacion.set(false);
    this.elegido.set(null);
    this.equipos.set([]);
  }

  private textoError(error: unknown): string {
    return error instanceof Error && error.message ? error.message : 'No se pudo completar la acción. Inténtalo de nuevo.';
  }
}
