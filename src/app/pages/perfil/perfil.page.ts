import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { TemaService } from '../../core/services/tema.service';
import { SesionService } from '../../core/services/sesion.service';
import { BibliotecaPersonalService } from '../../core/services/biblioteca-personal.service';

type FichaPerfil = { nombre: string; correo: string };

const CLAVE_PERFIL = 'bookshelf_perfil_local_v1';
const CLAVE_TEXTO = 'bookshelf_perfil_texto_grande';
const INVITADO: FichaPerfil = { nombre: 'Lector invitado', correo: '' };

@Component({
  selector: 'app-perfil',
  standalone: true,
  templateUrl: './perfil.page.html',
  styleUrls: ['./perfil.page.scss'],
  imports: [IonContent, FormsModule, RouterLink],
})
export class PerfilPage {
  private readonly biblioteca = inject(BibliotecaPersonalService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly sesion = inject(SesionService);
  readonly tema = inject(TemaService);
  readonly cerrando = signal(false);

  private get clavePerfil(): string {
    const id = this.sesion.usuario()?.id;
    return id ? `${CLAVE_PERFIL}:${id}` : CLAVE_PERFIL;
  }
  private readonly estado = toSignal(this.biblioteca.estado$, { initialValue: this.biblioteca.estadoActual });

  readonly configuracion = this.ruta.snapshot.data['configuracion'] === true;
  readonly perfil = signal<FichaPerfil>(INVITADO);
  readonly editando = signal(false);
  readonly textoGrande = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly detalle = signal('');
  readonly favoritos = computed(() => this.estado().favoritos.length);
  readonly prestamos = computed(() => this.estado().prestamos.filter(p => this.biblioteca.esPrestamoActivo(p)).length);
  readonly iniciales = computed(() => this.perfil().nombre.split(/\s+/).slice(0, 2).map(p => Array.from(p)[0]).join('').toLocaleUpperCase('es'));
  nombre = '';
  correo = '';

  readonly secciones = [
    { id: 'cuenta', texto: 'Datos de la cuenta', info: '' },
    { id: 'avisos', texto: 'Notificaciones', info: 'Los avisos de conexión y sincronización se muestran en Inicio. Esta versión no envía notificaciones push.' },
    { id: 'privacidad', texto: 'Privacidad', info: 'El nombre y el correo que escribas en Perfil se guardan en este dispositivo. No crean una cuenta ni se envían al servidor de pruebas.' },
    { id: 'accesibilidad', texto: 'Accesibilidad', info: 'Puedes usar texto más grande en Perfil y Configuración.' },
    { id: 'ayuda', texto: 'Ayuda y soporte', info: 'Usa Buscar para encontrar libros. Tus favoritos y préstamos se consultan desde el menú inferior.' },
    { id: 'acerca', texto: 'Acerca de BookShelf', info: 'Biblioteca digital de demostración. Proyecto académico para Android.' },
  ];

  ionViewWillEnter(): void {
    this.mensaje.set('');
    this.error.set('');
    this.detalle.set('');
    try {
      const datos = this.leerPerfil();
      this.perfil.set(datos);
      this.textoGrande.set(localStorage.getItem(CLAVE_TEXTO) === '1');
    } catch {
      this.error.set('No se pudieron leer tus datos locales.');
    }
    if (this.ruta.snapshot.queryParamMap.get('editar') === '1') this.abrirEditor();
    if (!this.configuracion) void this.biblioteca.inicializar().catch(() => {
      this.error.set('No se pudo cargar tu actividad de lectura.');
    });
  }

  abrirEditor(): void {
    const previo = this.perfil();
    this.nombre = previo === INVITADO ? '' : previo.nombre;
    this.correo = previo.correo;
    this.mensaje.set('');
    this.error.set('');
    this.editando.set(true);
  }

  cancelarEdicion(): void {
    this.editando.set(false);
    this.error.set('');
  }

  guardarPerfil(): void {
    const nombre = this.nombre.trim();
    const correo = this.correo.trim();
    if (!nombre || nombre.length > 70 || correo.length > 150 ||
      (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))) {
      this.error.set('Escribe un nombre y, si agregas un correo, comprueba que sea válido.');
      return;
    }
    try {
      const datos = { nombre, correo };
      localStorage.setItem(this.clavePerfil, JSON.stringify(datos));
      this.perfil.set(datos);
      this.editando.set(false);
      this.error.set('');
      this.mensaje.set('Perfil guardado en este dispositivo.');
    } catch {
      this.error.set('No se pudo guardar el perfil en este dispositivo.');
    }
  }

  async cerrarSesion(): Promise<void> {
    if (this.cerrando()) return;
    this.error.set('');
    this.cerrando.set(true);
    try {
      await this.sesion.cerrar();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.');
    } finally {
      this.cerrando.set(false);
    }
  }

  seleccionarDetalle(id: string): void {
    this.detalle.set(this.detalle() === id ? '' : id);
  }

  alternarTexto(): void {
    const grande = !this.textoGrande();
    try {
      localStorage.setItem(CLAVE_TEXTO, grande ? '1' : '0');
      this.textoGrande.set(grande);
      this.error.set('');
    } catch {
      this.error.set('No se pudo guardar la preferencia.');
    }
  }

  private leerPerfil(): FichaPerfil {
    const texto = localStorage.getItem(this.clavePerfil);
    const usuario = this.sesion.usuario();
    const nombreCuenta: unknown = usuario?.user_metadata['full_name'];
    const nombre = typeof nombreCuenta === 'string' && nombreCuenta.trim()
      ? nombreCuenta.trim().slice(0, 70)
      : 'Lector';
    if (!texto) return usuario ? { nombre, correo: usuario.email ?? '' } : INVITADO;
    const datos = JSON.parse(texto) as Partial<FichaPerfil> | null;
    return datos && typeof datos.nombre === 'string' && datos.nombre.trim() && typeof datos.correo === 'string'
      ? { nombre: datos.nombre, correo: datos.correo }
      : INVITADO;
  }
}
