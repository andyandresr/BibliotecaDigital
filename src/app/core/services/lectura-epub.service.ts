import { inject, Injectable } from '@angular/core';
import JSZip from 'jszip';
import { SesionService } from './sesion.service';

export const EDICIONES: Readonly<Record<string, { idGutenberg: number; sha256: string } | undefined>> = {
  'don-quijote-de-la-mancha': { idGutenberg: 2000, sha256: '9a40acbbc8e640fa0fdc51a057ab3905676d404c4ba44090184098d4d8244fc0' },
  'lazarillo-de-tormes': { idGutenberg: 320, sha256: '39f512f0e1f1ef3864ea7d49d52ccaa45a41540a81d0e80bcfbed9bdda08cda2' },
  miau: { idGutenberg: 52392, sha256: '9d5f4d26dc694360d3577033763bbde0ba6b08e5da327490a2c71db36125c034' },
};

export interface SeccionEpub {
  titulo: string;
  contenido: string;
}

interface DescargaEpub {
  clave: string;
  cuenta: string;
  id: string;
  archivo: ArrayBuffer;
}

export type FuenteLectura = 'editorial' | 'moderna' | 'mono';
export type ModoLectura = 'horizontal' | 'vertical' | 'continuo';
export type TonoLectura = 'app' | 'papel' | 'sepia' | 'tinta';

export interface LugarLectura {
  seccion: number;
  ancla: number;
  pagina?: number;
  diseno?: string;
}

interface ProgresoEpub {
  pagina?: number;
  diseno?: string;
  tono: TonoLectura;
  seccion: number;
  desplazamiento: number;
  letra: number;
  ancla: number | null;
  fuente: FuenteLectura;
  modo: ModoLectura;
  negrita: boolean;
  espaciado: boolean;
  marca: LugarLectura | null;
}

const formato = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'section', 'blockquote', 'pre', 'br', 'hr', 'em', 'strong', 'b', 'i', 'ul', 'ol', 'li', 'sup', 'sub', 'table', 'thead', 'tbody', 'tr', 'td', 'th']);
const excluir = new Set(['script', 'style', 'link', 'iframe', 'object', 'embed', 'img', 'svg', 'audio', 'video', 'form']);

function copiarTexto(origen: Node, destino: Node, documento: Document): void {
  if (origen.nodeType === Node.TEXT_NODE) {
    destino.appendChild(documento.createTextNode(origen.textContent ?? ''));
  } else if (origen instanceof Element && !excluir.has(origen.localName)) {
    const nodo = formato.has(origen.localName) ? documento.createElement(origen.localName) : destino;
    if (nodo !== destino) destino.appendChild(nodo);
    for (const hijo of Array.from(origen.childNodes)) copiarTexto(hijo, nodo, documento);
  }
}

function rutaInterna(paquete: string, archivo: string): string {
  const url = new URL(archivo, new URL(paquete, 'https://epub.invalid/'));
  if (url.origin !== 'https://epub.invalid') return '';
  return decodeURIComponent(url.pathname.slice(1));
}

async function extraerSecciones(archivo: ArrayBuffer): Promise<SeccionEpub[]> {
  const zip = await JSZip.loadAsync(archivo);
  const parser = new DOMParser();
  async function xml(ruta: string): Promise<Document> {
    const entrada = zip.file(ruta);
    if (!entrada) throw new Error('La edición EPUB está incompleta.');
    const doc = parser.parseFromString(await entrada.async('string'), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('No se pudo leer esta edición EPUB.');
    return doc;
  }
  const contenedor = await xml('META-INF/container.xml');
  const ruta = contenedor.getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
  if (!ruta) throw new Error('No se encontró el índice de esta edición.');
  const paquete = await xml(ruta);
  const entradas = new Map(
    Array.from(paquete.getElementsByTagNameNS('*', 'item'))
      .filter(item => item.getAttribute('media-type') === 'application/xhtml+xml')
      .map(item => [item.getAttribute('id'), item.getAttribute('href') ?? '']),
  );
  const secciones: SeccionEpub[] = [];
  for (const referencia of Array.from(paquete.getElementsByTagNameNS('*', 'itemref'))) {
    const enlace = entradas.get(referencia.getAttribute('idref'));
    if (!enlace) continue;
    const contenido = (await xml(rutaInterna(ruta, enlace))).getElementsByTagNameNS('*', 'body')[0];
    if (!contenido?.textContent?.trim()) continue;
    const visual = document.implementation.createHTMLDocument('');
    for (const nodo of Array.from(contenido.childNodes)) copiarTexto(nodo, visual.body, visual);
    if (!visual.body.textContent?.trim()) continue;
    const titulo = visual.body.querySelector('h1, h2, h3, h4')?.textContent?.replace(/\s+/g, ' ').trim();
    secciones.push({ titulo: titulo?.slice(0, 120) || 'Sección ' + (secciones.length + 1), contenido: visual.body.innerHTML });
  }
  if (!secciones.length) throw new Error('El EPUB no contiene texto legible.');
  return secciones;
}

@Injectable({ providedIn: 'root' })
export class LecturaEpubService {
  private readonly sesion = inject(SesionService);
  private base?: Promise<IDBDatabase>;

  async abrir(id: string): Promise<SeccionEpub[]> {
    const local = await this.local(id).catch(() => undefined);
    return extraerSecciones(local?.archivo ?? await this.obtener(id));
  }

  async descargado(id: string): Promise<boolean> {
    return Boolean(await this.local(id));
  }

  async descargar(id: string): Promise<void> {
    const cuenta = this.sesion.usuario()?.id;
    if (!cuenta) throw new Error('Inicia sesión para descargar libros.');
    const archivo = await this.obtener(id);
    if (this.sesion.usuario()?.id !== cuenta) throw new Error('Cambió la sesión. Vuelve a intentarlo.');
    const base = await this.abrirBase();
    await new Promise<void>((resolver, rechazar) => {
      const transaccion = base.transaction('libros', 'readwrite');
      transaccion.oncomplete = () => resolver();
      transaccion.onabort = () => rechazar(new Error('No se pudo guardar el EPUB en este dispositivo.'));
      transaccion.objectStore('libros').put({ clave: cuenta + ':' + id, cuenta, id, archivo } satisfies DescargaEpub);
    });
  }

  async descargas(): Promise<string[]> {
    const cuenta = this.sesion.usuario()?.id;
    if (!cuenta) return [];
    const base = await this.abrirBase();
    const solicitud = base.transaction('libros').objectStore('libros').index('cuenta').getAll(cuenta);
    return (await this.resultado<DescargaEpub[]>(solicitud)).map(libro => libro.id);
  }

  progreso(id: string): ProgresoEpub {
    const inicio: ProgresoEpub = { seccion: 0, desplazamiento: 0, letra: 18, ancla: null, fuente: 'editorial', modo: 'horizontal', negrita: false, espaciado: false, tono: 'app', marca: null };
    try {
      const datos = JSON.parse(localStorage.getItem(this.claveProgreso(id)) ?? 'null') as (Partial<ProgresoEpub> & { fuenteSans?: boolean }) | null;
      const seccion = datos?.seccion;
      const desplazamiento = datos?.desplazamiento;
      const letra = datos?.letra;
      const ancla = datos?.ancla;
      const marca = datos?.marca;
      return {
        ancla: typeof ancla === 'number' && Number.isSafeInteger(ancla) && ancla >= 0 ? ancla : null,
        fuente: datos?.fuente === 'moderna' || datos?.fuente === 'mono' ? datos.fuente : datos?.fuenteSans ? 'moderna' : 'editorial',
        modo: datos?.modo === 'vertical' || datos?.modo === 'continuo' ? datos.modo : 'horizontal',
        negrita: datos?.negrita === true,
        espaciado: datos?.espaciado === true,
        tono: datos?.tono === 'papel' || datos?.tono === 'sepia' || datos?.tono === 'tinta' ? datos.tono : 'app',
        pagina: Number.isSafeInteger(datos?.pagina) && (datos?.pagina ?? -1) >= 0 ? datos?.pagina : undefined,
        diseno: typeof datos?.diseno === 'string' ? datos.diseno : undefined,
        marca: marca && Number.isSafeInteger(marca.seccion) && marca.seccion >= 0 && Number.isSafeInteger(marca.ancla) && marca.ancla >= 0 ? marca : null,
        seccion: typeof seccion === 'number' && Number.isSafeInteger(seccion) && seccion >= 0 ? seccion : 0,
        desplazamiento: typeof desplazamiento === 'number' && Number.isFinite(desplazamiento) && desplazamiento >= 0 ? desplazamiento : 0,
        letra: typeof letra === 'number' && letra >= 14 && letra <= 30 ? letra : 18,
      };
    } catch {
      return inicio;
    }
  }

  guardarProgreso(id: string, progreso: ProgresoEpub): void {
    try { localStorage.setItem(this.claveProgreso(id), JSON.stringify({ ...progreso, actualizado: Date.now() })); } catch { return; }
  }

  ultimaLectura(id: string): number {
    try {
      const fecha = JSON.parse(localStorage.getItem(this.claveProgreso(id)) ?? 'null')?.actualizado;
      return Number.isFinite(fecha) ? fecha : 0;
    } catch { return 0; }
  }

  private claveProgreso(id: string): string {
    return 'bookshelf-lectura:' + (this.sesion.usuario()?.id ?? 'invitado') + ':' + id;
  }

  private async obtener(id: string): Promise<ArrayBuffer> {
    const edicion = EDICIONES[id];
    if (!edicion) throw new Error('Este libro todavía no tiene una edición para leer.');
    try {
      const config = await fetch('/assets/libros/origen.json', { signal: AbortSignal.timeout(4000) });
      const datos = config.ok ? await config.json() as { origen?: string } : {};
      const origen = datos.origen ?? '';
      const ruta = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/libros-ediciones\/$/.test(origen)
        ? origen + id + '.epub'
        : '/assets/libros/' + id + '.epub';
      const respuesta = await fetch(ruta, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (!respuesta.ok) throw new Error('EPUB no disponible.');
      const archivo = await respuesta.arrayBuffer();
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', archivo));
      const hash = Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
      if (hash !== edicion.sha256) throw new Error('La edición recibida no coincide.');
      return archivo;
    } catch {
      throw new Error('No se pudo abrir el EPUB. Comprueba tu conexión e inténtalo de nuevo.');
    }
  }

  private async local(id: string): Promise<DescargaEpub | undefined> {
    const cuenta = this.sesion.usuario()?.id;
    if (!cuenta) return undefined;
    const base = await this.abrirBase();
    return this.resultado(base.transaction('libros').objectStore('libros').get(cuenta + ':' + id));
  }

  private abrirBase(): Promise<IDBDatabase> {
    this.base ??= new Promise<IDBDatabase>((resolver, rechazar) => {
      const solicitud = indexedDB.open('bookshelf-epub', 1);
      solicitud.onupgradeneeded = () => {
        solicitud.result.createObjectStore('libros', { keyPath: 'clave' }).createIndex('cuenta', 'cuenta');
      };
      solicitud.onsuccess = () => resolver(solicitud.result);
      solicitud.onerror = () => rechazar(solicitud.error);
    }).catch((error: unknown) => {
      this.base = undefined;
      throw error;
    });
    return this.base;
  }

  private resultado<T>(solicitud: IDBRequest<T>): Promise<T> {
    return new Promise((resolver, rechazar) => {
      solicitud.onsuccess = () => resolver(solicitud.result);
      solicitud.onerror = () => rechazar(solicitud.error);
    });
  }
}
