import { describe, expect, it } from 'vitest';
import { distanciaHaversine, medirZona } from './zona-biblioteca';

describe('Zona de biblioteca', () => {
  const origen = { lat: 18.4861, lng: -69.9312 };

  it('devuelve cero para coordenadas iguales', () => {
    expect(distanciaHaversine(origen, origen)).toBe(0);
  });

  it('calcula en metros y obtiene el mismo resultado en ambas direcciones', () => {
    const a = { lat: 0, lng: 0 };
    const b = { lat: 0, lng: 1 };
    expect(distanciaHaversine(a, b)).toBeCloseTo(111194.9266, 3);
    expect(distanciaHaversine(a, b)).toBe(distanciaHaversine(b, a));
  });

  it('clasifica el interior, el límite y el exterior', () => {
    const punto = { lat: origen.lat + 0.002, lng: origen.lng };
    const distancia = distanciaHaversine(origen, punto);
    expect(medirZona(punto, origen, distancia)).toEqual({ distancia, dentro: true });
    expect(medirZona(punto, origen, 500).dentro).toBe(true);
    expect(medirZona(punto, origen, 100).dentro).toBe(false);
  });

  it('calcula el camino corto al cruzar el meridiano de 180 grados', () => {
    const metros = distanciaHaversine({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 });
    expect(metros).toBeCloseTo(22238.9853, 3);
  });
});
