import { afterNextRender, Component, computed, DestroyRef, effect, inject, Injector, signal, viewChild, type ElementRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon } from '@ionic/angular';
import { bookmark, bookmarkOutline, checkmarkOutline, chevronBackOutline, chevronForwardOutline, closeOutline, ellipsisHorizontal } from 'ionicons/icons';
import { EDICIONES, LecturaEpubService, type SeccionEpub, type LugarLectura, type ResaltadoLectura, type TonoLectura, type FuenteLectura, type ModoLectura } from '../core/services/lectura-epub.service';
import { LibroService } from '../core/services/libro.service';
import { SesionService } from '../core/services/sesion.service';
import { TemaService } from '../core/services/tema.service';
import { PaginacionLectura } from './lectura-paginacion';
import { htmlResaltado, obtenerResaltado } from './lectura-anotaciones';

@Component({
  standalone: true,
  selector: 'app-lectura',
  imports: [IonContent, IonButton, IonIcon, RouterLink],
  templateUrl: './lectura.page.html',
  styleUrl: './lectura.page.scss',
})
export class LecturaPage {
  private readonly servicio = inject(LecturaEpubService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly catalogo = inject(LibroService);
  private readonly injector = inject(Injector);
  private readonly destruir = inject(DestroyRef);
  private readonly visor = viewChild<ElementRef<HTMLElement>>('visor');
  private readonly hoja = viewChild<ElementRef<HTMLElement>>('hoja');
  readonly sesion = inject(SesionService);
  readonly tema = inject(TemaService);
  readonly iconos = { bookmark, bookmarkOutline, checkmarkOutline, chevronBackOutline, chevronForwardOutline, closeOutline, ellipsisHorizontal };
  readonly id = this.ruta.snapshot.paramMap.get('id') ?? '';
  readonly libro = EDICIONES[this.id] ? this.catalogo.obtenerLibroPorId(this.id) : undefined;
  readonly fuente = EDICIONES[this.id]?.idGutenberg;
  readonly secciones = signal<SeccionEpub[]>([]);
  readonly indice = signal(0);
  readonly seccion = computed(() => this.secciones()[this.indice()]);
  readonly pagina = signal(0);
  readonly paginas = signal(1);
  readonly pos = signal(0);
  readonly letra = signal(18);
  readonly tipografia = signal<FuenteLectura>('editorial');
  readonly modo = signal<ModoLectura>('horizontal');
  readonly selector = signal<'modo' | 'fuente' | null>(null);
  readonly nombreModo = computed(() => this.modos.find(opcion => opcion.id === this.modo())?.nombre);
  readonly nombreFuente = computed(() => this.fuentes.find(opcion => opcion.id === this.borrador().tipografia)?.nombre);
  readonly controles = signal(false);
  readonly fuentes = [
    { id: 'editorial', nombre: 'Editorial' }, { id: 'moderna', nombre: 'Moderna' }, { id: 'mono', nombre: 'Monoespaciada' },
  ] as const;
  readonly modos = [
    { id: 'horizontal', nombre: 'Páginas hacia los lados' }, { id: 'vertical', nombre: 'Páginas arriba y abajo' },
    { id: 'continuo', nombre: 'Desplazamiento continuo' },
  ] as const;
  readonly negrita = signal(false);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly descargado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly panel = signal<'menu' | 'temas' | 'personalizar' | 'contenido' | 'buscar' | null>(null);
  readonly espaciado = signal(false);
  readonly tono = signal<TonoLectura>('app');
  readonly tonos: ReadonlyArray<{ id: TonoLectura; nombre: string }> = [
    { id: 'app', nombre: 'BookShelf' }, { id: 'papel', nombre: 'Papel' },
    { id: 'sepia', nombre: 'Sepia' }, { id: 'tinta', nombre: 'Tinta' },
  ];
  readonly borrador = signal({ tipografia: 'editorial' as FuenteLectura, negrita: false, espaciado: false, tono: 'app' as TonoLectura });
  readonly muestra = computed(() => {
    const parte = this.seccion();
    if (!parte) return '';
    const texto = new DOMParser().parseFromString(parte.contenido, 'text/html').body.textContent ?? '';
    return texto.slice(this.pos(), this.pos() + 360).replace(/\s+/g, ' ').trim() || texto.trim().slice(0, 360);
  });
  readonly pestanaContenido = signal<'capitulos' | 'marcadores' | 'resaltados'>('capitulos');
  readonly pestanasContenido = [
    { id: 'capitulos', nombre: 'Capítulos' },
    { id: 'marcadores', nombre: 'Marcadores' },
    { id: 'resaltados', nombre: 'Resaltados' },
  ] as const;
  readonly marcas = signal<LugarLectura[]>([]);
  readonly resaltados = signal<ResaltadoLectura[]>([]);
  readonly seleccion = signal<ResaltadoLectura | null>(null);
  readonly cuerpoLectura = computed(() => {
    const contenido = this.seccion()?.contenido ?? '';
    const indice = this.indice();
    return htmlResaltado(contenido, this.resaltados().filter(item => item.seccion === indice));
  });
  readonly marcaActual = computed(() => this.marcas().find(marca =>
    marca.seccion === this.indice() &&
    (marca.diseno === this.diseno && marca.pagina !== undefined
      ? marca.pagina
      : this.paginacion?.ubicar(marca.ancla)) === this.pagina()
  ));
  readonly marcada = computed(() => !!this.marcaActual());
  readonly consulta = signal('');
  readonly resultados = signal<Array<{ seccion: number; ancla: number; extracto: string }>>([]);
  private paginacion?: PaginacionLectura;
  private diseno = '';
  private destino: { ancla: number; ultimo?: boolean; antigua?: number; desplazamiento?: number; pagina?: number; diseno?: string } | null = null;
  private toque?: { x: number; y: number; borde: number };
  private evitarClicHasta = 0;
  private activo = false;

  constructor() {
    effect(() => {
      if (!this.panel()) this.selector.set(null);
    });
    effect(onCleanup => {
      const visor = this.visor()?.nativeElement;
      if (!visor || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.repaginar());
      observer.observe(visor);
      onCleanup(() => observer.disconnect());
    });
    const guardar = () => { if (this.activo) this.guardarProgreso(); };
    const leerSeleccion = () => {
      const hoja = this.hoja()?.nativeElement;
      this.seleccion.set(this.activo && hoja && !this.panel()
        ? obtenerResaltado(hoja, document.getSelection(), this.indice()) : null);
    };
    document.addEventListener('selectionchange', leerSeleccion);
    globalThis.addEventListener('pagehide', guardar);
    document.addEventListener('visibilitychange', guardar);
    this.destruir.onDestroy(() => {
      globalThis.removeEventListener('pagehide', guardar);
      document.removeEventListener('visibilitychange', guardar);
      document.removeEventListener('selectionchange', leerSeleccion);
    });
  }

  ionViewWillEnter(): void {
    this.activo = true;
    this.controles.set(false);
    if (!this.libro) return;
    void this.actualizarDescarga();
    if (!this.secciones().length) void this.cargar();
    else this.despuesDeRenderizar();
  }

  ionViewWillLeave(): void {
    this.guardarProgreso();
    this.activo = false;
    this.panel.set(null);
  }

  async cargar(): Promise<void> {
    if (!this.libro || this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    try {
      const secciones = await this.servicio.abrir(this.id);
      const progreso = this.servicio.progreso(this.id);
      this.indice.set(Math.min(progreso.seccion, secciones.length - 1));
      this.letra.set(progreso.letra);
      this.tipografia.set(progreso.fuente);
      this.modo.set(progreso.modo);
      this.negrita.set(progreso.negrita);
      this.espaciado.set(progreso.espaciado);
      this.tono.set(progreso.tono);
      this.marcas.set(progreso.marcas.filter(marca => marca.seccion < secciones.length));
      this.resaltados.set(progreso.resaltados.filter(resaltado => resaltado.seccion < secciones.length));
      this.pos.set(progreso.ancla ?? 0);
      this.destino = { ancla: progreso.ancla ?? 0, antigua: progreso.ancla === null ? progreso.desplazamiento : undefined, pagina: progreso.pagina, diseno: progreso.diseno, desplazamiento: progreso.desplazamiento };
      this.secciones.set(secciones);
      this.despuesDeRenderizar();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo abrir el libro.');
    } finally {
      this.cargando.set(false);
    }
  }

  cerrar(): void {
    this.guardarProgreso();
    const origen = this.ruta.snapshot.queryParamMap.get('desde');
    void this.router.navigateByUrl(origen === 'descargas' ? '/descargas' : origen === 'favoritos' ? '/tabs/favoritos' : origen === 'prestamos' ? '/tabs/prestamos' : origen === 'inicio' ? '/tabs/inicio' : '/tabs/buscar');
  }

  async descargar(): Promise<void> {
    if (this.descargado() || this.guardando()) return;
    this.guardando.set(true);
    this.aviso.set('');
    try {
      await this.servicio.descargar(this.id);
      this.descargado.set(true);
      this.aviso.set('Libro guardado. Puedes leerlo sin internet.');
    } catch (error) {
      this.aviso.set(error instanceof Error ? error.message : 'No se pudo descargar el libro.');
    } finally {
      this.guardando.set(false);
    }
  }

  ir(seccion: number, ancla = 0, ultimo = false, lugar?: LugarLectura): void {
    if (seccion < 0 || seccion >= this.secciones().length) return;
    this.panel.set(null);
    this.destino = { ancla, ultimo, pagina: lugar?.pagina, diseno: lugar?.diseno };
    this.indice.set(seccion);
    this.despuesDeRenderizar();
  }

  paso(delta: number): void {
    if (this.panel()) return;
    const meta = this.pagina() + delta;
    if (meta >= 0 && meta < this.paginas()) this.irPagina(meta);
    else if (delta > 0 && this.indice() + 1 < this.secciones().length) this.ir(this.indice() + 1);
    else if (delta < 0 && this.indice() > 0) this.ir(this.indice() - 1, 0, true);
  }

  irPagina(pagina: number): void {
    if (!this.paginacion || !Number.isInteger(pagina)) return;
    const nueva = Math.max(0, Math.min(this.paginacion.paginas - 1, pagina));
    this.mostrarPagina(nueva);
    if (this.modo() === 'continuo') this.leerPosicionVertical();
    else this.pos.set(this.paginacion.anclaDe(nueva));
    this.guardarProgreso();
  }

  cambiarLetra(cambio: number): void {
    this.letra.update(letra => Math.max(14, Math.min(30, letra + cambio)));
    this.despuesDeRenderizar();
  }

  personalizar(): void {
    this.selector.set(null);
    this.borrador.set({ tipografia: this.tipografia(), negrita: this.negrita(), espaciado: this.espaciado(), tono: this.tono() });
    this.panel.set('personalizar');
  }

  alternarSelector(tipo: 'modo' | 'fuente'): void {
    this.selector.update(valor => valor === tipo ? null : tipo);
  }

  elegirFuente(tipografia: FuenteLectura): void {
    this.selector.set(null);
    this.borrador.update(valor => ({ ...valor, tipografia }));
  }

  elegirModo(modo: ModoLectura): void {
    this.selector.set(null);
    if (modo === this.modo()) return;
    this.destino = { ancla: this.pos() };
    this.modo.set(modo);
    this.despuesDeRenderizar();
  }

  alternarControles(evento?: MouseEvent): void {
    if (!this.seccion() || (evento?.target instanceof Element && evento.target.closest('button, input, select, a, .panel-lector'))) return;
    if (this.panel() || document.getSelection()?.toString()) return;
    if (evento && evento instanceof PointerEvent && evento.pointerType === 'touch' && performance.now() < this.evitarClicHasta) return;
    this.controles.update(valor => !valor);
    this.visor()?.nativeElement.focus({ preventScroll: true });
  }

  cambiarBorrador(opcion: 'negrita' | 'espaciado'): void {
    this.borrador.update(valor => ({ ...valor, [opcion]: !valor[opcion] }));
  }

  elegirTono(tono: TonoLectura): void {
    this.borrador.update(valor => ({ ...valor, tono }));
  }

  restablecerBorrador(): void {
    this.borrador.set({ tipografia: 'editorial', negrita: false, espaciado: false, tono: 'app' });
  }

  aplicarPersonalizacion(): void {
    const valor = this.borrador();
    this.tipografia.set(valor.tipografia);
    this.negrita.set(valor.negrita);
    this.espaciado.set(valor.espaciado);
    this.tono.set(valor.tono);
    this.panel.set('temas');
    this.despuesDeRenderizar();
  }

  abrirContenido(): void {
    this.pestanaContenido.set('capitulos');
    this.panel.set('contenido');
  }

  marcar(): void {
    if (!this.paginacion) return;
    const anterior = this.marcaActual();
    if (anterior) {
      this.quitarMarca(anterior);
    } else {
      const marca = { seccion: this.indice(), ancla: this.pos(), pagina: this.pagina(), diseno: this.diseno };
      this.marcas.update(marcas => [marca, ...marcas].slice(0, 200));
      this.aviso.set('Marcador guardado');
      this.guardarProgreso();
    }
  }

  quitarMarca(marca: LugarLectura): void {
    this.marcas.update(marcas => marcas.filter(item => item !== marca));
    this.aviso.set('Marcador quitado');
    this.guardarProgreso();
  }

  resaltarSeleccion(): void {
    const resaltado = this.seleccion();
    if (!resaltado || resaltado.seccion !== this.indice()) return;
    if (this.resaltados().some(item => item.seccion === resaltado.seccion &&
      item.ancla === resaltado.ancla && item.fin === resaltado.fin)) {
      document.getSelection()?.removeAllRanges();
      return;
    }
    this.resaltados.update(items => [resaltado, ...items].slice(0, 200));
    document.getSelection()?.removeAllRanges();
    this.seleccion.set(null);
    this.aviso.set('Resaltado guardado');
    this.guardarProgreso();
    this.despuesDeRenderizar();
  }

  quitarResaltado(resaltado: ResaltadoLectura): void {
    this.resaltados.update(items => items.filter(item => item !== resaltado));
    this.aviso.set('Resaltado quitado');
    this.guardarProgreso();
    this.despuesDeRenderizar();
  }

  buscar(texto: string): void {
    this.consulta.set(texto);
    const consulta = texto.trim().toLocaleLowerCase('es');
    if (consulta.length < 2) { this.resultados.set([]); return; }
    const resultados: Array<{ seccion: number; ancla: number; extracto: string }> = [];
    for (const [seccion, parte] of this.secciones().entries()) {
      const nodo = new DOMParser().parseFromString(parte.contenido, 'text/html');
      const textoOriginal = nodo.body.textContent ?? '';
      const normal = textoOriginal.toLocaleLowerCase('es');
      let posicion = normal.indexOf(consulta);
      while (posicion !== -1 && resultados.length < 40) {
        resultados.push({ seccion, ancla: posicion, extracto: textoOriginal.slice(Math.max(0, posicion - 32), posicion + consulta.length + 60).replace(/\s+/g, ' ').trim() });
        posicion = normal.indexOf(consulta, posicion + consulta.length);
      }
      if (resultados.length >= 40) break;
    }
    this.resultados.set(resultados);
  }

  registrarToque(evento: TouchEvent): void {
    this.evitarClicHasta = 0;
    const punto = evento.touches.item(0);
    const visor = this.visor()?.nativeElement;
    const borde = !visor ? 0 : visor.scrollHeight - visor.clientHeight - visor.scrollTop < 2 ? 1 : visor.scrollTop < 2 ? -1 : 0;
    this.toque = punto && evento.touches.length === 1 ? { x: punto.clientX, y: punto.clientY, borde } : undefined;
  }

  terminarToque(evento: TouchEvent): void {
    const origen = this.toque;
    this.toque = undefined;
    const punto = evento.changedTouches.item(0);
    if (!origen || !punto || window.getSelection()?.toString()) return;
    const x = punto.clientX - origen.x;
    const y = punto.clientY - origen.y;
    if (Math.max(Math.abs(x), Math.abs(y)) > 12) this.evitarClicHasta = performance.now() + 400;
    const modo = this.modo();
    if (modo === 'horizontal' && Math.abs(x) >= 42 && Math.abs(x) > Math.abs(y) * 1.25) this.paso(x < 0 ? 1 : -1);
    if (modo !== 'horizontal' && Math.abs(y) >= 42 && Math.abs(y) > Math.abs(x) * 1.25) {
      const delta = y < 0 ? 1 : -1;
      if (modo === 'vertical') this.paso(delta);
      else {
        const visor = this.visor()?.nativeElement;
        if (visor && (origen.borde === delta || visor.scrollHeight - visor.clientHeight < 2)) this.ir(this.indice() + delta, 0, delta < 0);
      }
    }
  }

  tecla(evento: KeyboardEvent): void {
    if (this.panel() || /^(INPUT|SELECT|BUTTON|A)$/.test((evento.target as HTMLElement)?.tagName)) return;
    if ((evento.key === 'Enter' || evento.key === ' ') && evento.target === this.visor()?.nativeElement) {
      evento.preventDefault();
      this.alternarControles();
    } else if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(evento.key) ||
      (this.modo() !== 'horizontal' && ['ArrowDown', 'ArrowUp'].includes(evento.key))) {
      evento.preventDefault();
      this.paso(['ArrowRight', 'ArrowDown', 'PageDown'].includes(evento.key) ? 1 : -1);
    }
  }

  guardarProgreso(): void {
    if (!this.seccion() || this.destino) return;
    this.servicio.guardarProgreso(this.id, {
      tituloSeccion: this.seccion()?.titulo,
      seccion: this.indice(), desplazamiento: this.modo() === 'continuo' ? this.visor()?.nativeElement.scrollTop ?? 0 : 0, ancla: this.pos(), letra: this.letra(),
      fuente: this.tipografia(), modo: this.modo(), negrita: this.negrita(), espaciado: this.espaciado(), marcas: this.marcas(), resaltados: this.resaltados(), tono: this.tono(), pagina: this.pagina(), diseno: this.diseno,
    });
  }

  private despuesDeRenderizar(): void {
    afterNextRender(() => this.repaginar(), { injector: this.injector });
  }

  private repaginar(): void {
    const visor = this.visor()?.nativeElement;
    const hoja = this.hoja()?.nativeElement;
    if (!this.activo || !visor?.clientWidth || !visor.clientHeight || !hoja) return;
    hoja.style.setProperty('--columna', visor.clientWidth + 'px');
    const continuo = this.modo() === 'continuo';
    this.paginacion = new PaginacionLectura(hoja, visor.clientWidth, continuo ? visor.clientHeight : 0);
    this.paginas.set(this.paginacion.paginas);
    const anterior = this.diseno;
    this.diseno = [visor.clientWidth, visor.clientHeight, this.letra(), this.tipografia(), +this.negrita(), +this.espaciado(), continuo ? 'c' : 'p'].join(':');
    const destino = this.destino;
    this.destino = null;
    const antigua = destino?.antigua ?? 0;
    if (continuo) {
      const ancla = destino?.ancla ?? this.pos();
      if (destino?.ultimo) visor.scrollTop = visor.scrollHeight;
      else if (destino?.diseno === this.diseno && destino.desplazamiento !== undefined) visor.scrollTop = destino.desplazamiento;
      else if (destino || anterior !== this.diseno) visor.scrollTop = this.paginacion.alturaDe(ancla);
      this.leerPosicionVertical();
      this.guardarProgreso();
      return;
    }
    const guardada = destino?.diseno === this.diseno ? destino?.pagina : undefined;
    const pagina = destino?.ultimo ? this.paginacion.paginas - 1
      : guardada !== undefined ? Math.min(this.paginacion.paginas - 1, guardada)
        : !destino && anterior === this.diseno ? Math.min(this.paginacion.paginas - 1, this.pagina())
      : antigua > 0 ? Math.min(this.paginacion.paginas - 1, Math.floor(antigua / visor.clientHeight))
        : this.paginacion.ubicar(destino?.ancla ?? this.pos());
    this.mostrarPagina(pagina);
    if (destino) this.pos.set(destino.ultimo || antigua > 0 ? this.paginacion.anclaDe(pagina) : destino.ancla);
    this.guardarProgreso();
  }

  private mostrarPagina(pagina: number): void {
    this.pagina.set(pagina);
    const visor = this.visor()?.nativeElement;
    if (!visor || !this.paginacion) return;
    if (this.modo() === 'continuo') visor.scrollTop = pagina * visor.clientHeight;
    else visor.scrollLeft = pagina * this.paginacion.ancho;
  }

  registrarDesplazamiento(): void {
    if (this.modo() !== 'continuo' || this.destino || !this.activo) return;
    this.leerPosicionVertical();
    this.guardarProgreso();
  }

  private leerPosicionVertical(): void {
    const visor = this.visor()?.nativeElement;
    if (!visor || !this.paginacion) return;
    const alFinal = visor.scrollHeight - visor.clientHeight - visor.scrollTop < 2;
    this.pagina.set(alFinal ? this.paginas() - 1 : Math.floor(visor.scrollTop / visor.clientHeight));
    this.pos.set(this.paginacion.anclaEnAltura(visor.scrollTop));
  }

  private async actualizarDescarga(): Promise<void> {
    this.descargado.set(await this.servicio.descargado(this.id).catch(() => false));
  }
}
