import type { ResaltadoLectura } from '../core/services/lectura-epub.service';

export function obtenerResaltado(hoja: HTMLElement, seleccion: Selection | null, seccion: number): ResaltadoLectura | null {
  if (!seleccion?.rangeCount || seleccion.isCollapsed) return null;
  const rango = seleccion.getRangeAt(0);
  if (!hoja.contains(rango.startContainer) || !hoja.contains(rango.endContainer)) return null;

  const previo = hoja.ownerDocument.createRange();
  previo.selectNodeContents(hoja);
  previo.setEnd(rango.startContainer, rango.startOffset);
  const ancla = previo.toString().length;
  const original = rango.toString();
  const texto = original.replace(/\s+/g, ' ').trim();
  if (!texto || original.length > 1200) return null;

  return { seccion, ancla, fin: ancla + original.length, texto };
}

export function htmlResaltado(html: string, resaltados: readonly ResaltadoLectura[]): string {
  if (!resaltados.length) return html;
  const cuerpo = new DOMParser().parseFromString(html, 'text/html').body;
  const lector = cuerpo.ownerDocument.createTreeWalker(cuerpo, NodeFilter.SHOW_TEXT);
  const nodos: Text[] = [];
  while (lector.nextNode()) nodos.push(lector.currentNode as Text);

  const tramos: Array<{ ancla: number; fin: number }> = [];
  for (const { ancla, fin } of [...resaltados].sort((a, b) => a.ancla - b.ancla)) {
    const anterior = tramos.at(-1);
    if (anterior && ancla <= anterior.fin) anterior.fin = Math.max(anterior.fin, fin);
    else tramos.push({ ancla, fin });
  }

  let comienzo = 0;
  let indice = 0;
  for (const nodo of nodos) {
    const original = nodo.data;
    const limite = comienzo + original.length;
    while (indice < tramos.length && tramos[indice].fin <= comienzo) indice++;
    if (indice < tramos.length && tramos[indice].ancla < limite) {
      const fragmento = cuerpo.ownerDocument.createDocumentFragment();
      let posicion = 0;
      for (let i = indice; i < tramos.length && tramos[i].ancla < limite; i++) {
        const inicio = Math.max(0, tramos[i].ancla - comienzo);
        const fin = Math.min(original.length, tramos[i].fin - comienzo);
        if (inicio > posicion) fragmento.append(original.slice(posicion, inicio));
        const marca = cuerpo.ownerDocument.createElement('mark');
        marca.textContent = original.slice(inicio, fin);
        fragmento.append(marca);
        posicion = fin;
      }
      fragmento.append(original.slice(posicion));
      nodo.replaceWith(fragmento);
    }
    comienzo = limite;
  }

  return cuerpo.innerHTML;
}
