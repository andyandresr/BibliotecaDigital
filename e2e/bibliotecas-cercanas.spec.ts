import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 204 }));
});

test('abre Bibliotecas cercanas desde Inicio y actualiza el mapa y la zona durante el rastreo', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(DeviceMotionEvent, 'requestPermission', {
      configurable: true,
      value: async () => 'granted',
    });
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 18.4861, longitude: -69.9312, accuracy: 12 });
  await page.goto('/tabs/inicio', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /Bibliotecas cercanas/ }).click();
  await expect(page.getByRole('heading', { name: 'Bibliotecas cercanas' })).toBeVisible();
  await page.getByRole('button', { name: 'Obtener ubicación' }).click();
  await expect(page.getByText('18.48610°')).toBeVisible();
  await expect(page.getByText('±12.0 m')).toBeVisible();
  await expect(page.getByText('Dentro de la zona')).toBeVisible();
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(3);

  await page.getByRole('button', { name: 'Iniciar rastreo' }).click();
  await expect(page.getByText('Rastreo activo')).toBeVisible();
  await expect(page.getByText(/Actualizaciones recibidas: [1-9]/)).toBeVisible();
  await context.setGeolocation({ latitude: 18.4961, longitude: -69.9312, accuracy: 15 });
  await expect(page.getByText('18.49610°')).toBeVisible();
  await expect(page.getByText('Fuera de la zona')).toBeVisible();
  await expect(page.getByText('Saliste de la zona.')).toBeVisible();

  await page.getByRole('button', { name: 'Activar sensor' }).click();
  await expect(page.getByRole('button', { name: 'Detener sensor' })).toBeVisible();
  await expect.poll(async () => {
    await page.evaluate(() => window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
      accelerationIncludingGravity: { x: 26, y: 0, z: 9.8 },
    })));
    return page.getByText('Sacudida detectada: mapa centrado.').isVisible();
  }).toBe(true);
  await expect(page.getByText('26.00')).toBeVisible();
  await page.getByRole('button', { name: 'Detener sensor' }).click();
  await page.getByRole('button', { name: 'Detener rastreo' }).click();
  await expect(page.getByText('Rastreo detenido')).toBeVisible();
  await context.setGeolocation({ latitude: 18.4861, longitude: -69.9312, accuracy: 12 });
  await expect(page.getByText('18.49610°')).toBeVisible();
});

test('explica cuando el sistema no concede permiso y no coloca un marcador de usuario', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (_: PositionCallback, error: PositionErrorCallback) =>
        error({ code: 1, message: 'Denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }),
    });
  });
  await page.goto('/bibliotecas-cercanas', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Obtener ubicación' }).click();
  await expect(page.getByRole('alert')).toContainText('Permiso de ubicación denegado');
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1);
});
