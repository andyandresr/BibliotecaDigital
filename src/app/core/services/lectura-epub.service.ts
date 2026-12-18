import { inject, Injectable } from '@angular/core';
import JSZip from 'jszip';
import { SesionService } from './sesion.service';

export const EDICIONES: Readonly<Record<string, { idGutenberg?: number; sha256: string; privada?: true; retiradas?: readonly number[] } | undefined>> = {
  'don-quijote-de-la-mancha': { idGutenberg: 2000, sha256: '9a40acbbc8e640fa0fdc51a057ab3905676d404c4ba44090184098d4d8244fc0' },
  'lazarillo-de-tormes': { idGutenberg: 320, sha256: '39f512f0e1f1ef3864ea7d49d52ccaa45a41540a81d0e80bcfbed9bdda08cda2' },
  miau: { idGutenberg: 52392, sha256: '9d5f4d26dc694360d3577033763bbde0ba6b08e5da327490a2c71db36125c034' },
  'orgullo-y-prejuicio': { sha256: 'e2bb8a906ffd0e867e7bb4f68b9da2f6143e83a76e58c8b4dd2d2ce2bdddaad4' },
  'el-retrato-de-dorian-gray': { sha256: 'ba802735d0bcd4fa85262f67ae82e5e5097ab3a78d383b09eae94cc870ca4d50' },
  'sherlock-holmes': { sha256: '7f0f0bb987d9dc12dc86e98118cd4019d80419b96d6a12ec9383a7c758da68d0' },
  'el-origen-de-las-especies': { sha256: '19ea05ef3b3eee666659b1e6c66e121145c6d0735e61f8cd93f90f701ff58aac' },
  'emilio-o-de-la-educacion': { sha256: '108eab462e1e49ff9bb99f1037a5b37d84977e01ccbd645a1fed8a2cbd1184d7' },
  'el-principe-feliz': { sha256: '71fdc3f0a6c3b6e40246f7849b3920d12d1d46761ca76bb6783fdfe41c661333' },
  'maria-jorge-isaacs': { sha256: 'a390a0e1ede099b4113521bf92cb6be7f0adf4f26ae867c06da9cd0d46317e20' },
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
  edicion?: string;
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

export interface ResaltadoLectura {
  seccion: number;
  ancla: number;
  fin: number;
  texto: string;
}

function esLugarLectura(valor: LugarLectura | null | undefined): valor is LugarLectura {
  return !!valor && Number.isSafeInteger(valor.seccion) && valor.seccion >= 0 &&
    Number.isSafeInteger(valor.ancla) && valor.ancla >= 0;
}

function esResaltadoLectura(valor: ResaltadoLectura | null): valor is ResaltadoLectura {
  return !!valor && esLugarLectura(valor) && Number.isSafeInteger(valor.fin) && valor.fin > valor.ancla &&
    valor.fin - valor.ancla <= 1200 && typeof valor.texto === 'string' && valor.texto.length > 0 &&
    valor.texto.length <= 1200;
}

interface ProgresoEpub {
  edicion?: string;
  tituloSeccion?: string;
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
  marcas: LugarLectura[];
  resaltados: ResaltadoLectura[];
}

const formato = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'section', 'blockquote', 'pre', 'br', 'hr', 'em', 'strong', 'b', 'i', 'ul', 'ol', 'li', 'sup', 'sub', 'table', 'thead', 'tbody', 'tr', 'td', 'th']);
const excluir = new Set(['script', 'style', 'link', 'iframe', 'object', 'embed', 'img', 'svg', 'audio', 'video', 'form']);

function copiarTexto(origen: Node, destino: Node, documento: Document, ilustraciones: boolean): void {
  if (ilustraciones && origen instanceof Element && origen.localName === 'img') {
    const src = origen.getAttribute('src') ?? '';
    if (src.length > 800050 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) return;
    const imagen = documento.createElement('img');
    imagen.src = src;
    imagen.alt = (origen.getAttribute('alt') ?? '').slice(0, 180);
    for (const nombre of ['width', 'height']) {
      const valor = Number(origen.getAttribute(nombre));
      if (Number.isSafeInteger(valor) && valor > 0 && valor <= 5000) imagen.setAttribute(nombre, String(valor));
    }
    destino.appendChild(imagen);
    return;
  }
  if (origen.nodeType === Node.TEXT_NODE) {
    destino.appendChild(documento.createTextNode(origen.textContent ?? ''));
  } else if (origen instanceof Element && !excluir.has(origen.localName)) {
    const nodo = formato.has(origen.localName) ? documento.createElement(origen.localName) : destino;
    if (nodo !== destino) destino.appendChild(nodo);
    for (const hijo of Array.from(origen.childNodes)) copiarTexto(hijo, nodo, documento, ilustraciones);
  }
}

function rutaInterna(paquete: string, archivo: string): string {
  const url = new URL(archivo, new URL(paquete, 'https://epub.invalid/'));
  if (url.origin !== 'https://epub.invalid') return '';
  return decodeURIComponent(url.pathname.slice(1));
}

async function extraerSecciones(archivo: ArrayBuffer, ilustraciones: boolean): Promise<SeccionEpub[]> {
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
    for (const nodo of Array.from(contenido.childNodes)) copiarTexto(nodo, visual.body, visual, ilustraciones);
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
    const edicion = EDICIONES[id];
    const vigente = !edicion?.retiradas || local?.edicion === edicion.sha256;
    const archivo = local && vigente ? local.archivo : await this.obtener(id);
    if (local && !vigente) await this.guardarArchivo(id, local.cuenta, archivo).catch(() => undefined);
    return extraerSecciones(archivo, edicion?.privada === true);
  }

  async descargado(id: string): Promise<boolean> {
    return Boolean(await this.local(id));
  }

  async descargar(id: string): Promise<void> {
    const cuenta = this.sesion.usuario()?.id;
    if (!cuenta) throw new Error('Inicia sesión para descargar libros.');
    const archivo = await this.obtener(id);
    await this.guardarArchivo(id, cuenta, archivo);
  }

  private async guardarArchivo(id: string, cuenta: string, archivo: ArrayBuffer): Promise<void> {
    const base = await this.abrirBase();
    if (this.sesion.usuario()?.id !== cuenta) throw new Error('Cambió la sesión. Vuelve a intentarlo.');
    await new Promise<void>((resolver, rechazar) => {
      const transaccion = base.transaction('libros', 'readwrite');
      transaccion.oncomplete = () => resolver();
      transaccion.onabort = () => rechazar(new Error('No se pudo guardar el EPUB en este dispositivo.'));
      transaccion.objectStore('libros').put({ clave: cuenta + ':' + id, cuenta, id, archivo, edicion: EDICIONES[id]?.sha256 } satisfies DescargaEpub);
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
    const inicio: ProgresoEpub = { seccion: 0, desplazamiento: 0, letra: 18, ancla: null, fuente: 'editorial', modo: 'horizontal', negrita: false, espaciado: false, tono: 'app', marcas: [], resaltados: [] };
    try {
      const datos = JSON.parse(localStorage.getItem(this.claveProgreso(id)) ?? 'null') as (Partial<ProgresoEpub> & { fuenteSans?: boolean; marca?: LugarLectura | null }) | null;
      const edicion = EDICIONES[id];
      const retiradas = datos && datos.edicion !== edicion?.sha256 ? (edicion?.retiradas ?? []) : [];
      const indice = typeof datos?.seccion === 'number' && Number.isSafeInteger(datos.seccion) && datos.seccion >= 0 ? datos.seccion : 0;
      const antes = (i: number) => i - retiradas.filter(n => n < i).length;
      const quitada = retiradas.includes(indice);
      const ajustar = <T extends { seccion: number }>(lista: T[]): T[] =>
        lista.filter(lugar => !retiradas.includes(lugar.seccion)).map(lugar => ({ ...lugar, seccion: antes(lugar.seccion) }));
      const seccion = antes(indice);
      const desplazamiento = quitada ? 0 : datos?.desplazamiento;
      const letra = datos?.letra;
      const ancla = quitada ? 0 : datos?.ancla;
      const marcaAnterior = datos?.marca;
      return {
        ancla: typeof ancla === 'number' && Number.isSafeInteger(ancla) && ancla >= 0 ? ancla : null,
        fuente: datos?.fuente === 'moderna' || datos?.fuente === 'mono' ? datos.fuente : datos?.fuenteSans ? 'moderna' : 'editorial',
        modo: datos?.modo === 'vertical' || datos?.modo === 'continuo' ? datos.modo : 'horizontal',
        negrita: datos?.negrita === true,
        espaciado: datos?.espaciado === true,
        tono: datos?.tono === 'papel' || datos?.tono === 'sepia' || datos?.tono === 'tinta' ? datos.tono : 'app',
        pagina: !quitada && Number.isSafeInteger(datos?.pagina) && (datos?.pagina ?? -1) >= 0 ? datos?.pagina : undefined,
        diseno: !quitada && typeof datos?.diseno === 'string' ? datos.diseno : undefined,
        marcas: ajustar(Array.isArray(datos?.marcas) ? datos.marcas.filter(esLugarLectura).slice(0, 200)
          : esLugarLectura(marcaAnterior) ? [marcaAnterior] : []),
        resaltados: ajustar(Array.isArray(datos?.resaltados) ? datos.resaltados.filter(esResaltadoLectura).slice(0, 200) : []),
        seccion: typeof seccion === 'number' && Number.isSafeInteger(seccion) && seccion >= 0 ? seccion : 0,
        desplazamiento: typeof desplazamiento === 'number' && Number.isFinite(desplazamiento) && desplazamiento >= 0 ? desplazamiento : 0,
        letra: typeof letra === 'number' && letra >= 14 && letra <= 30 ? letra : 18,
      };
    } catch {
      return inicio;
    }
  }

  guardarProgreso(id: string, progreso: ProgresoEpub): void {
    try { localStorage.setItem(this.claveProgreso(id), JSON.stringify({ ...progreso, edicion: EDICIONES[id]?.sha256, actualizado: Date.now() })); } catch { return; }
  }

  resumenLectura(id: string): { fecha: number; tituloSeccion: string } | null {
    try {
      const datos = JSON.parse(localStorage.getItem(this.claveProgreso(id)) ?? 'null');
      if (!Number.isFinite(datos?.actualizado) || datos.actualizado <= 0) return null;
      const edicion = EDICIONES[id];
      const quitada = datos.edicion !== edicion?.sha256 && edicion?.retiradas?.includes(datos.seccion);
      const tituloSeccion = !quitada && typeof datos.tituloSeccion === 'string' ? datos.tituloSeccion.trim().slice(0, 120) : '';
      return { fecha: datos.actualizado, tituloSeccion };
    } catch { return null; }
  }

  ultimaLectura(id: string): number {
    return this.resumenLectura(id)?.fecha ?? 0;
  }

  private claveProgreso(id: string): string {
    return 'bookshelf-lectura:' + (this.sesion.usuario()?.id ?? 'invitado') + ':' + id;
  }

  private async obtener(id: string): Promise<ArrayBuffer> {
    const edicion = EDICIONES[id];
    if (!edicion) throw new Error('Este libro todavía no tiene una edición para leer.');
    const nombre = id + '.epub';
    const cargar = async (ruta: string): Promise<ArrayBuffer> => {
      const respuesta = await fetch(ruta, { signal: AbortSignal.timeout(30000) });
      if (!respuesta.ok) throw new Error('EPUB no disponible.');
      const archivo = await respuesta.arrayBuffer();
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', archivo));
      const hash = Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
      if (hash !== edicion.sha256) throw new Error('La edición recibida no coincide.');
      return archivo;
    };
    try {
      return await cargar('/assets/libros/' + (edicion.privada ? 'privados/' : '') + nombre);
    } catch {
      if (edicion.idGutenberg) {
        try {
          const config = await fetch('/assets/libros/origen.json', { signal: AbortSignal.timeout(4000) });
          const datos = config.ok ? await config.json() as { origen?: string } : {};
          const origen = datos.origen ?? '';
          if (/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/libros-ediciones\/$/.test(origen)) {
            return await cargar(origen + nombre);
          }
        } catch {}
      }
      throw new Error('No se pudo abrir esta edición EPUB. Cierra el lector y vuelve a intentarlo.');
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
