import type { Libro } from './libro.model';
import type { TipoColeccion } from './sincronizacion.model';

export interface FavoritoGuardado {
  libroId?: string;
  titulo: string;
  autor: string;
  categoria: string;
  zoom?: number;
}

export interface PrestamoGuardado {
  id: string;
  libroId?: string;
  titulo: string;
  autor: string;
  fecha: string;
  estado: string;
  fechaRegistro?: string;
  fechaDevolucion?: string;
}

export interface EstadoBibliotecaPersonal {
  favoritos: FavoritoGuardado[];
  prestamos: PrestamoGuardado[];
  descargas: Libro[];
  solicitudes: { tipo: TipoColeccion; libroId: string }[];
  cargando: boolean;
  cargado: boolean;
  error: string;
}
