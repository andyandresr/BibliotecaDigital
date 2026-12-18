import { expect, test, type Page } from '@playwright/test';

async function entrarComoInvitado(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'BookShelf', exact: true })).toBeVisible();
  await page.locator('ion-button.start-button').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('ion-button.guest-button').click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
}

async function abrirBuscar(page: Page) {
  await page.locator('ion-tab-button[tab="buscar"]').click();
  await expect(page).toHaveURL(/\/tabs\/buscar$/);
}

test('el invitado explora y recibe avisos sin guardar solicitudes', async ({ page }) => {
  await entrarComoInvitado(page);
  const avisoInicio = page.locator('.guest-notice');
  await expect(avisoInicio).toContainText('Estás explorando BookShelf como invitado.');
  await expect(avisoInicio.locator('.guest-login-button')).toBeVisible();
  await abrirBuscar(page);
  await expect(page.getByText('Compartir libros', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Añadir a favoritos: El príncipe feliz' }).click();
  const aviso = page.getByRole('alertdialog');
  await expect(aviso).toContainText('Inicia sesión para guardar este libro en tus favoritos.');
  await aviso.getByRole('button', { name: 'Seguir explorando' }).click();
  await expect(aviso).toHaveCount(0);
  await page.getByRole('button', { name: 'Préstamo de El príncipe feliz' }).click();
  await expect(aviso).toContainText('Inicia sesión para solicitar este préstamo.');
  await aviso.getByRole('button', { name: 'Seguir explorando' }).click();
  await expect(aviso).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Favorito pendiente:/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Préstamo pendiente:/ })).toHaveCount(0);

  await page.locator('ion-tab-button[tab="favoritos"]').click();
  await expect(page.getByText('Aún no tienes favoritos.')).toBeVisible();
  await page.locator('ion-tab-button[tab="prestamos"]').click();
  await expect(page.getByText('Aún no tienes préstamos.')).toBeVisible();
  await page.locator('ion-tab-button[tab="perfil"]').click();
  await expect(page.getByRole('heading', { name: 'Invitado' })).toBeVisible();
  await page.getByText('Identificarse', { exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/compartir');
  await expect(page).toHaveURL(/\/login$/);
});

test('el lector inicia sesión, accede a su perfil y vuelve a invitado al cerrar', async ({ page }) => {
  const url = 'https://bookshelfprueba.supabase.co';
  let usuario: { id: string; email: string; aud: string; user_metadata: Record<string, string> } = {
    id: 'c0426a8d-30cc-4c65-a62d-90dcff12e889',
    email: 'lector@example.test',
    aud: 'authenticated',
    user_metadata: { full_name: 'Lucía de Prueba' },
  };
  let llamadasLogin = 0;
  let llamadasLogout = 0;
  await page.context().route('**/assets/supabase.config.json', route =>
    route.fulfill({ json: { url, publishableKey: 'sb_publishable_prueba_aislada' } }));
  await page.context().route(url + '/auth/v1/**', async route => {
    const peticion = route.request();
    const path = new URL(peticion.url()).pathname;
    const headers = { 'access-control-allow-origin': '*' };
    if (peticion.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: {
        ...headers,
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'POST, GET, OPTIONS',
      } });
    } else if (path.endsWith('/token')) {
      llamadasLogin++;
      expect(peticion.postDataJSON()).toMatchObject({ email: usuario.email, password: 'clave-de-prueba' });
      await route.fulfill({ headers, json: {
        access_token: 'token-de-prueba', refresh_token: 'refresh-de-prueba', expires_in: 3600,
        token_type: 'bearer', user: usuario,
      } });
    } else if (path.endsWith('/logout')) {
      llamadasLogout++;
      await route.fulfill({ headers, status: 204 });
    } else {
      await route.fulfill({ headers, status: 404, json: { message: 'Ruta no prevista' } });
    }
  });
  await page.goto('/bienvenida');
  await page.locator('ion-button.start-button').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('ion-input#email input').fill(usuario.email);
  await page.locator('ion-input#password input').fill('clave-de-prueba');
  await page.locator('ion-button.login-button').click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  expect(llamadasLogin).toBe(1);
  await expect(page.getByRole('heading', { name: 'Hola, Lucía', exact: true })).toBeVisible();

  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/tabs\/inicio$/);

  const reabierta = await page.context().newPage();
  try {
    await reabierta.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(reabierta).toHaveURL(/\/tabs\/inicio$/);
    await expect(reabierta.getByRole('heading', { name: 'Hola, Lucía', exact: true })).toBeVisible();
    await reabierta.locator('ion-tab-button[tab="perfil"]').click();
    await expect(reabierta.getByText('Lucía de Prueba', { exact: true })).toBeVisible();
    expect(llamadasLogin).toBe(1);
  } finally {
    await reabierta.close();
  }

  await expect(page.locator('.guest-notice')).toHaveCount(0);
  await expect(page.locator('.guest-login-button')).toHaveCount(0);
  await abrirBuscar(page);
  await expect(page.getByText('Compartir libros', { exact: true })).toBeVisible();
  await page.locator('ion-tab-button[tab="perfil"]').click();
  await expect(page.getByText(usuario.email, { exact: true })).toBeVisible();
  await expect(page.getByText('Lucía de Prueba', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Configuración' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  expect(llamadasLogout).toBe(1);
  await expect(page.getByRole('heading', { name: 'Hola, lector', exact: true })).toBeVisible();
  await expect(page.locator('.guest-notice')).toBeVisible();
  await expect(page.locator('.guest-login-button')).toBeVisible();
  await page.locator('ion-tab-button[tab="perfil"]').click();
  await expect(page.getByRole('heading', { name: 'Invitado' })).toBeVisible();
  await expect(page.getByText(usuario.email, { exact: true })).toHaveCount(0);

  usuario = {
    id: '810561cc-981c-4819-8441-fc3519887976',
    email: 'segunda@example.test',
    aud: 'authenticated',
    user_metadata: {},
  };
  await page.goto('/login');
  await page.locator('ion-input#email input').fill(usuario.email);
  await page.locator('ion-input#password input').fill('clave-de-prueba');
  await page.locator('ion-button.login-button').click();
  await expect(page).toHaveURL('http://localhost:4200/tabs/inicio');
  await expect(page.getByRole('heading', { name: 'Hola', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hola, lector', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Añadir mi nombre' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Miguel de Prueba');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await page.locator('ion-tab-button[tab="inicio"]').click();
  await expect(page.getByRole('heading', { name: 'Hola, Miguel', exact: true })).toBeVisible();
  expect(llamadasLogin).toBe(2);
});

test('Regístrate abre el formulario y solicita confirmación con el nombre elegido', async ({ page }) => {
  const url = 'https://bookshelfprueba.supabase.co';
  let solicitudes = 0;
  await page.route('**/assets/supabase.config.json', route =>
    route.fulfill({ json: { url, publishableKey: 'sb_publishable_prueba_aislada' } }));
  await page.route(url + '/auth/v1/signup**', async route => {
    const peticion = route.request();
    const headers = { 'access-control-allow-origin': '*' };
    if (peticion.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: {
        ...headers, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS',
      } });
      return;
    }
    solicitudes++;
    expect(peticion.postDataJSON()).toMatchObject({
      email: 'nueva@example.test', data: { full_name: 'Lectora de prueba' },
      code_challenge_method: 's256',
    });
    await route.fulfill({ headers, json: {
      id: '56a2bf4c-df14-4840-b8d2-43b61305d692',
      email: 'nueva@example.test', aud: 'authenticated',
    } });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Regístrate' }).click();
  const modal = page.locator('ion-modal');
  await expect(modal.getByText('Crea tu cuenta')).toBeVisible();
  await modal.locator('ion-input[name="nombre"] input').fill('Lectora de prueba');
  await modal.locator('ion-input[name="correoRegistro"] input').fill('nueva@example.test');
  await modal.locator('ion-input[name="claveRegistro"] input').fill('clave-de-prueba');
  await modal.locator('ion-input[name="confirmarClave"] input').fill('clave-diferente');
  await modal.getByText('Crear cuenta', { exact: true }).click();
  await expect(modal.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');
  expect(solicitudes).toBe(0);
  await modal.locator('ion-input[name="confirmarClave"] input').fill('clave-de-prueba');
  await modal.getByText('Crear cuenta', { exact: true }).click();
  await expect(modal.getByText('Confirma tu correo')).toBeVisible();
  expect(solicitudes).toBe(1);
  await modal.getByText('Volver a iniciar sesión', { exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(page).toHaveURL(/\/login$/);
});

test('Cancelar y la X cierran el registro sin enviar el formulario', async ({ page }) => {
  const url = 'https://bookshelfprueba.supabase.co';
  let solicitudes = 0;
  await page.route('**/assets/supabase.config.json', route =>
    route.fulfill({ json: { url, publishableKey: 'sb_publishable_prueba_aislada' } }));
  await page.route(url + '/auth/v1/signup**', route => {
    solicitudes++;
    return route.abort();
  });
  await page.goto('/login');
  const abrir = page.getByRole('button', { name: 'Regístrate' });
  const modal = page.locator('ion-modal');
  const clave = modal.locator('ion-input[name="claveRegistro"] input');
  for (const accion of ['Cancelar', 'Cerrar registro']) {
    await abrir.click();
    await expect(modal.getByText('Crea tu cuenta')).toBeVisible();
    await expect(clave).toHaveValue('');
    await modal.locator('ion-input[name="nombre"] input').fill('Lectora de prueba');
    await modal.locator('ion-input[name="correoRegistro"] input').fill('nueva@example.test');
    await clave.fill('clave-de-prueba');
    await modal.locator('ion-input[name="confirmarClave"] input').fill('clave-de-prueba');
    await expect(modal.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
    await modal.getByRole('button', { name: accion }).click();
    await expect(modal).toBeHidden();
    await expect(page).toHaveURL(/\/login$/);
    expect(solicitudes).toBe(0);
  }
  await abrir.click();
  await expect(clave).toHaveValue('');
});

test('la navegación inferior funciona sin menú lateral en pantallas estrechas y anchas', async ({ page }) => {
  await page.route('**/assets/supabase.config.json', route => route.fulfill({ json: {} }));
  for (const width of [393, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/tabs/inicio', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('ion-menu, ion-split-pane')).toHaveCount(0);
    await expect(page.locator('ion-tab-bar[slot="bottom"] ion-tab-button')).toHaveCount(5);
    await expect(page.locator('ion-tab-bar[slot="bottom"]')).toBeVisible();
    await abrirBuscar(page);
    await expect(page.locator('ion-menu, ion-split-pane')).toHaveCount(0);
  }
});
