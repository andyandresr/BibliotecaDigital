import type { AuthError } from '@supabase/supabase-js';

export function mensajeAcceso(error?: AuthError | null): string {
  if (error?.code === 'email_not_confirmed') return 'Confirma tu correo antes de iniciar sesión.';
  if (error?.status === 429) return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';
  if (error?.code === 'invalid_credentials' || error?.status === 400 || error?.status === 401) {
    return 'No se pudo iniciar sesión. Revisa el correo y la contraseña.';
  }
  return 'No se pudo conectar con Supabase. Revisa tu conexión e inténtalo de nuevo.';
}

export function mensajeRegistro(error: AuthError): string {
  if (error.code === 'email_address_not_authorized') {
    return 'El proyecto de prueba no puede enviar un correo de confirmación a esta dirección.';
  }
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Revisa que el correo esté escrito correctamente.';
  if (error.code === 'weak_password') return 'Escoge una contraseña más segura.';
  if (error.code === 'signup_disabled') return 'El registro de nuevos lectores está desactivado en este momento.';
  if (error.status === 429) return 'Hay un límite temporal de registros o correos. Espera unos minutos y vuelve a intentarlo.';
  if (error.name === 'AuthRetryableFetchError' && ![500, 502, 503, 504].includes(error.status ?? 0)) {
    return 'BookShelf no pudo llegar a Supabase. Revisa la conexión y vuelve a intentar el registro.';
  }
  if (error.code === 'unexpected_failure' || error.status === 500) {
    return 'El servidor no pudo completar el registro. Si se repite, revisa el envío del correo de confirmación.';
  }
  return 'No se pudo completar el registro. Inténtalo de nuevo más tarde.';
}
