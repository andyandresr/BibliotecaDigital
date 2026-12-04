
export interface Libro {
  // Identificador único del libro.
  id: string;

  // Información bibliográfica.
  titulo: string;
  autor: string;
  categoria: string;

  disponible?: boolean;

  colorPortada: string;
  iniciales: string;
  estiloPortada?: string;

  destacado: boolean;
}
