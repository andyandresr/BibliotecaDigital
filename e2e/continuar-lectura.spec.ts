import { expect, test, type Page } from '@playwright/test';

async function mostrarControles(page: Page) {
  const cerrar = page.getByRole('button', { name: 'Cerrar libro' });
  await expect(page.locator('.visor-lector .texto')).toBeVisible();
  if (!await cerrar.isVisible()) await page.locator('.visor-lector').click();
  return cerrar;
}

test.beforeEach(async ({ page }) => {
  await page.route('**/assets/supabase.config.json', route => route.fulfill({ json: {} }));
});

test('Inicio y Buscar abren el lector como invitado y Continuar recupera el último capítulo', async ({ page }) => {
  await page.goto('/tabs/inicio');
  await expect(page.getByRole('region', { name: 'Continuar', exact: true })).toHaveCount(0);
  const portada = page.getByRole('button', { name: 'Abrir Don Quijote de la Mancha', exact: true });
  await portada.tap();
  await expect(page).toHaveURL(/\/lectura\/don-quijote-de-la-mancha[?]desde=inicio$/);
  await mostrarControles(page);
  await page.getByRole('button', { name: 'Más opciones de lectura' }).click();
  await page.getByRole('button', { name: 'Contenido', exact: true }).click();
  const destino = page.getByRole('list', { name: 'Capítulos del libro' }).getByRole('button').nth(1);
  const titulo = (await destino.innerText()).replace(/\s+\d+\s*$/, '').replace(/\s+/g, ' ').trim();
  await destino.click();
  await expect(page.locator('.visor-lector .texto')).toBeVisible();
  await (await mostrarControles(page)).click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  const fila = page.getByRole('region', { name: 'Continuar', exact: true });
  const continua = fila.getByRole('link', { name: 'Continuar Don Quijote de la Mancha' });
  await expect(continua).toContainText(titulo);
  await expect(continua.locator('img')).toHaveCSS('width', '46px');
  await expect(continua.locator('img')).toHaveCSS('height', '65px');
  await expect.poll(() => continua.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await continua.click();
  await expect(page.locator('.visor-lector .texto')).toBeVisible();
  await (await mostrarControles(page)).click();
  await page.getByRole('link', { name: 'Buscar libros', exact: true }).click();
  await expect(page).toHaveURL('http://localhost:4200/tabs/buscar');
  await page.getByRole('link', { name: 'Abrir Lazarillo de Tormes', exact: true }).click();
  await expect(page).toHaveURL(/\/lectura\/lazarillo-de-tormes[?]desde=buscar$/);
  await (await mostrarControles(page)).click();
  await expect(page).toHaveURL(/\/tabs\/buscar$/);
  await page.goto('/tabs/inicio');
  await expect(fila.getByRole('link').first()).toHaveAccessibleName('Continuar Lazarillo de Tormes');
});

test('Continuar no recorta el historial después de cuatro libros', async ({ page }) => {
  await page.addInitScript(() => {
    const ids = ['el-principe-feliz', 'don-quijote-de-la-mancha', 'lazarillo-de-tormes', 'miau', 'maria-jorge-isaacs', 'sherlock-holmes', 'emilio-o-de-la-educacion', 'el-origen-de-las-especies', 'el-retrato-de-dorian-gray', 'orgullo-y-prejuicio'];
    ids.forEach((id, i) => localStorage.setItem('bookshelf-lectura:invitado:' + id, JSON.stringify({ seccion: 1, actualizado: 10 + i, tituloSeccion: i === 9 ? 'Capítulo 1' : '' })));
    localStorage.setItem('bookshelf-lectura:otra-cuenta:don-quijote-de-la-mancha', JSON.stringify({ seccion: 1, actualizado: 100, tituloSeccion: 'Lectura de otra cuenta' }));
  });
  await page.goto('/tabs/inicio');
  const area = page.getByRole('region', { name: 'Continuar', exact: true });
  await expect(area.getByRole('link')).toHaveCount(10);
  await expect(area.getByRole('link').first()).toHaveAccessibleName('Continuar Orgullo y prejuicio');
  await expect(area.getByText('Lectura de otra cuenta')).toHaveCount(0);
  const fila = area.locator('.continuar-fila');
  expect(await fila.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(page.locator('app-inicio ion-searchbar')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Bibliotecas cercanas' })).toBeVisible();
  await expect(area.locator('.continuar-flecha')).toHaveCount(10);
  await expect(area.locator('.continuar-texto span').first()).toHaveText('Jane Austen');
  if (process.env.BOOKSHELF_PREVIEW) {
    await expect.poll(() => area.locator('img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: process.env.BOOKSHELF_PREVIEW, animations: 'disabled' });
  }
  await fila.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(area.getByRole('link', { name: 'Continuar El príncipe feliz' })).toBeInViewport();
});

test('una pulsación larga en Inicio conserva el menú de detalles y no abre el lector', async ({ page }) => {
  await page.goto('/tabs/inicio');
  const portada = page.getByRole('button', { name: 'Abrir Don Quijote de la Mancha', exact: true });
  await portada.evaluate(el => {
    const toque = new Touch({ identifier: 1, target: el, clientX: 60, clientY: 320 });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [toque] }));
  });
  await expect(page.getByRole('button', { name: 'Ver detalles', exact: true })).toBeVisible();
  await portada.evaluate(el => {
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true }));
    (el as HTMLButtonElement).click();
  });
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
});
