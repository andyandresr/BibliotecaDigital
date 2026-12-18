export interface Punto {
  lat: number;
  lng: number;
}

const radioTierra = 6371000;
const rad = (grados: number) => grados * Math.PI / 180;

export function distanciaHaversine(a: Punto, b: Punto): number {
  const lat = rad(b.lat - a.lat);
  const lng = rad(b.lng - a.lng);
  const h = Math.sin(lat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(lng / 2) ** 2;
  const acotado = Math.max(0, Math.min(1, h));
  return 2 * radioTierra * Math.atan2(Math.sqrt(acotado), Math.sqrt(1 - acotado));
}

export function medirZona(posicion: Punto, centro: Punto, radio: number) {
  const distancia = distanciaHaversine(posicion, centro);
  return { distancia, dentro: distancia <= radio };
}
