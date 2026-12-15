interface Tramo {
  nodo: Text;
  inicio: number;
  fin: number;
}

export class PaginacionLectura {
  readonly paginas: number;
  private readonly tramos: Tramo[] = [];
  private readonly longitud: number;
  private readonly rango: Range;

  constructor(private readonly hoja: HTMLElement, readonly ancho: number, private readonly alto = 0) {
    this.paginas = Math.max(1, (alto ? 1 + Math.ceil(Math.max(0, hoja.scrollHeight - alto) / alto) : Math.ceil((hoja.scrollWidth - 1) / ancho)));
    const lector = hoja.ownerDocument.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
    this.rango = hoja.ownerDocument.createRange();
    let total = 0;
    while (lector.nextNode()) {
      const nodo = lector.currentNode as Text;
      if (!nodo.length) continue;
      this.tramos.push({ nodo, inicio: total, fin: total + nodo.length });
      total += nodo.length;
    }
    this.longitud = total;
  }

  coordenada(ancla: number): number {
    if (!this.tramos.length) return 0;
    const posicion = Math.max(0, Math.min(this.longitud - 1, Math.trunc(ancla)));
    let a = 0;
    let b = this.tramos.length - 1;
    while (a < b) {
      const medio = (a + b) >>> 1;
      if (this.tramos[medio].fin <= posicion) a = medio + 1;
      else b = medio;
    }
    const tramo = this.tramos[a];
    const offset = posicion - tramo.inicio;
    this.rango.setStart(tramo.nodo, offset);
    this.rango.setEnd(tramo.nodo, offset + 1);
    const rect = this.rango.getClientRects()[0];
    if (!rect) {
      this.rango.selectNodeContents(tramo.nodo);
    }
    const referencia = rect ?? this.rango.getClientRects()[0];
    if (!referencia) return -1;
    const origen = this.hoja.getBoundingClientRect();
    return this.alto ? referencia.top - origen.top : referencia.left - origen.left;
  }

  paginaDe(ancla: number): number {
    const coordenada = this.coordenada(ancla);
    return coordenada === -1 ? -1 : Math.min(this.paginas - 1, Math.max(0, Math.floor((coordenada + 0.5) / (this.alto || this.ancho))));
  }

  anclaEnAltura(alto: number): number {
    if (alto < 1) return 0;
    return this.buscarAncla(alto, ancla => this.coordenada(ancla) + 1);
  }

  alturaDe(ancla: number): number {
    for (let i = ancla; i < Math.min(ancla + 60, this.longitud); i++) {
      const altura = this.coordenada(i);
      if (altura >= 0) return altura;
    }
    return 0;
  }

  anclaDe(pagina: number): number {
    if (pagina <= 0) return 0;
    return this.buscarAncla(pagina, ancla => this.paginaDe(ancla));
  }

  private buscarAncla(meta: number, posicion: (ancla: number) => number): number {
    let a = 0;
    let b = Math.max(0, this.longitud - 1);
    while (a < b) {
      const medio = (a + b) >>> 1;
      const actual = posicion(medio);
      if (actual >= meta) b = medio;
      else a = medio + 1;
    }
    return a;
  }

  ubicar(ancla: number): number {
    for (let i = ancla; i < Math.min(ancla + 60, this.longitud); i++) {
      const pagina = this.paginaDe(i);
      if (pagina >= 0) return pagina;
    }
    return 0;
  }
}
