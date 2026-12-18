import { CapacitorHttp } from '@capacitor/core';
import { TileLayer, type Coords, type DoneCallback, type TileLayerOptions } from 'leaflet';

export function esEmuladorAndroid(): boolean {
  return /Android.*\b(?:sdk_gphone\w*|Android SDK built for x86|Emulator)\b/i.test(navigator.userAgent);
}

export class TeselasEmulador extends TileLayer {
  constructor(opciones: TileLayerOptions) {
    super('http://10.0.2.2:8791/tiles/{z}/{x}/{y}.png', opciones);
  }

  override createTile(coords: Coords, done: DoneCallback): HTMLElement {
    const imagen = document.createElement('img');
    imagen.alt = '';
    imagen.onload = () => done(undefined, imagen);
    imagen.onerror = () => done(new Error('Imagen de mapa no disponible.'), imagen);
    void CapacitorHttp.get({
      url: this.getTileUrl(coords),
      connectTimeout: 3500,
      readTimeout: 12000,
    }).then(respuesta => {
      if (respuesta.status !== 200 || typeof respuesta.data?.png !== 'string' ||
        !/^[A-Za-z0-9+/=]+$/.test(respuesta.data.png)) throw new Error('Mapa local no disponible.');
      imagen.src = 'data:image/png;base64,' + respuesta.data.png;
    }).catch(() => done(new Error('Mapa local no disponible.'), imagen));
    return imagen;
  }
}
