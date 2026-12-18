import { expect, test } from '@playwright/test';

test('BookShelf abre aunque la configuración de sesión siga esperando', async ({ page }) => {
  let liberar!: () => void;
  const espera = new Promise<void>(resolver => { liberar = resolver; });
  let configuracionSolicitada = false;
  await page.route('**/assets/supabase.config.json', async ruta => {
    configuracionSolicitada = true;
    await espera;
    await ruta.fulfill({ json: {} });
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => configuracionSolicitada).toBe(true);
    await expect(page.getByRole('heading', { name: 'BookShelf', exact: true })).toBeVisible({ timeout: 2800 });
  } finally {
    liberar();
  }
});
