import { describe, expect, it } from 'vitest';
import { AuthError } from '@supabase/supabase-js';
import { mensajeAcceso, mensajeRegistro } from './errores-auth';

describe('Mensajes de acceso y registro', () => {
  it('distingue falta de confirmación de credenciales incorrectas', () => {
    expect(mensajeAcceso(new AuthError('error', 400, 'email_not_confirmed'))).toContain('Confirma tu correo');
    expect(mensajeAcceso(new AuthError('error', 400, 'invalid_credentials'))).toContain('correo y la contraseña');
  });

  it('explica la restricción de correo del proyecto de prueba', () => {
    expect(mensajeRegistro(new AuthError('error', 403, 'email_address_not_authorized'))).toContain('no puede enviar');
  });

  it('distingue el límite temporal de una falla de servidor', () => {
    expect(mensajeRegistro(new AuthError('error', 429))).toContain('límite temporal');
    expect(mensajeRegistro(new AuthError('error', 500))).toContain('correo de confirmación');
  });
});
