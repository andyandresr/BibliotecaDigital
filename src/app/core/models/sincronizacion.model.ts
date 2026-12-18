export interface RegistroSincronizable {
  titulo: string;
  autor: string;
}

export type TipoColeccion = 'favoritos' | 'prestamos' | 'descargas';

export interface AccionesColeccion {
  favoritos: 'agregar' | 'quitar';
  prestamos: 'registrar' | 'devolver';
  descargas: 'guardar' | 'quitar';
}

export interface OperacionSincronizacion {
  id: string;
  tipo: TipoColeccion;
  accion: AccionesColeccion[TipoColeccion];
  fecha: string;
  datos: RegistroSincronizable[];
  solicitud?: { libroId: string; dato: RegistroSincronizable };
  libroIdObjetivo?: string;
}

export interface ConfirmacionSincronizacion {
  id: string;
  tipo: TipoColeccion;
  accion: AccionesColeccion[TipoColeccion];
  fecha: string;
  recibidoEn: string;
}

export interface RegistroSincronizacion {
  version: 1;
  colecciones: Partial<Record<TipoColeccion, RegistroSincronizable[] | null>>;
  pendientes: OperacionSincronizacion[];
  confirmadas: ConfirmacionSincronizacion[];
}

export interface ResumenSincronizacion {
  pendientes: number;
  confirmadas: number;
}

export interface EstadoSincronizacion extends ResumenSincronizacion {
  confirmadasEnSesion: number;
  conectado: boolean;
  sincronizando: boolean;
  error: string;
}
