# Prueba de BookShelf con Supabase Auth

Esta rama de prueba conserva la sincronización AP4 local. Supabase se usa únicamente para identificar al lector; no recibe los favoritos, préstamos ni fichas en esta etapa. No se migran los datos de prueba anteriores a ninguna cuenta.

1. Crea un proyecto Free de Supabase dedicado a la prueba. Habilita el proveedor de correo y crea o invita una cuenta de prueba. El correo debe estar confirmado para iniciar sesión.
2. En el proyecto, copia el valor de Project URL y la clave Publishable (prefijo sb_publishable_). Completa los campos url y publishableKey en src/assets/supabase.config.json. No uses claves Secret o service_role ni guardes contraseñas en el repositorio.
3. Para personalizar el perfil inicial, usa el campo full_name en los metadatos de usuario de la cuenta. También puedes editar el nombre de perfil en la app. Editar el correo visible no cambia el correo de autenticación.
4. Ejecuta npm ci, npm run test:unit, npm run build y npx cap sync android. Instala el APK debug en un entorno de prueba. La cuenta se autentica por internet y el catálogo de invitado sigue siendo local.
5. Valida invitado, inicio de sesión y cierre de sesión. La prueba web usa respuestas simuladas; comprobar una cuenta real requiere un proyecto activo y sus credenciales de prueba.

El cierre de sesión del lector afecta solo a la sesión actual. La biblioteca de fichas se almacena localmente por lector, y los PDF/EPUB importados por Wi-Fi Direct siguen siendo archivos de este dispositivo. El proyecto de Supabase no recibe esos archivos.

El backend AP4 actual sigue siendo una API de demostración para el emulador. No se debe publicar en internet ni usar para datos reales. Recuperación de contraseñas, migración de las colecciones y roles de administrador quedan para otra etapa.

## Registro desde Android

El enlace Regístrate usa Supabase Auth con confirmación por correo y retorno PKCE. En Authentication → URL Configuration, añade com.bookshelf.andyandresr://auth/confirm como redirección exacta. La app no necesita claves secretas ni enlaces con comodines.

El proveedor de correo integrado de Supabase solo entrega a miembros autorizados del proyecto. Antes de permitir que se registren lectores externos, configura un proveedor SMTP propio en Authentication → Emails → SMTP Settings. Conserva la confirmación de correo activada. No se validó una entrega real a lectores externos.
