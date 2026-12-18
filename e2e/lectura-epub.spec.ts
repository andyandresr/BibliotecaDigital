import { expect, test, type Page } from '@playwright/test';

async function mostrarControles(page: Page) {
  const cerrar = page.getByRole('button', { name: 'Cerrar libro' });
  const visor = page.locator('.visor-lector');
  await expect(visor).toBeVisible();
  if (!await cerrar.isVisible()) await visor.click();
  await expect(cerrar).toBeVisible();
}

async function abrirMenu(page: Page) {
  await mostrarControles(page);
  await page.getByRole('button', { name: 'Más opciones de lectura' }).click();
}

async function contenido(page: Page) {
  await abrirMenu(page);
  await page.getByRole('button', { name: 'Contenido', exact: true }).click();
  return page.getByRole('list', { name: 'Capítulos del libro' });
}

async function temas(page: Page) {
  await mostrarControles(page);
  await page.getByRole('button', { name: 'Temas y configuraciones' }).click();
}

async function cerrarPanel(page: Page) {
  await page.getByRole('button', { name: 'Cerrar opciones' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route('**/assets/libros/origen.json', route => route.fulfill({ json: {} }));
});

test('el lector abre las diez obras completas desde sus portadas en Buscar', async ({ page }) => {
  await page.goto('/tabs/buscar');
  await expect(page.getByRole('heading', { name: 'El principito', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cien años de soledad', exact: true })).toHaveCount(0);
  for (const [titulo, id] of [
    ['Don Quijote de la Mancha', 'don-quijote-de-la-mancha'],
    ['Lazarillo de Tormes', 'lazarillo-de-tormes'],
    ['Miau', 'miau'],
    ['El príncipe feliz', 'el-principe-feliz'],
    ['María', 'maria-jorge-isaacs'],
    ['Orgullo y prejuicio', 'orgullo-y-prejuicio'],
    ['El retrato de Dorian Gray', 'el-retrato-de-dorian-gray'],
    ['Sherlock Holmes: El sabueso de los Baskerville', 'sherlock-holmes'],
    ['El origen de las especies', 'el-origen-de-las-especies'],
    ['Emilio, o De la educación', 'emilio-o-de-la-educacion'],
  ]) {
    await page.goto('/tabs/buscar');
    await expect(page.getByRole('link', { name: 'Leer EPUB: ' + titulo })).toHaveCount(0);
    await page.getByRole('link', { name: 'Abrir ' + titulo, exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/lectura/' + id + '[?]desde=buscar$'));
    await expect(page.getByRole('heading', { name: titulo, exact: true }).first()).toBeVisible();
    const opciones = await contenido(page);
    await expect(opciones).toBeVisible();
    const total = await opciones.getByRole('button').count();
    expect(total).toBeGreaterThan(2);
    await opciones.getByRole('button').nth(1).click();
    await expect(page.locator('article.texto')).toHaveText(/.{80,}/s);
    await (await contenido(page)).getByRole('button').nth(total - 2).click();
    await expect(page.locator('article.texto')).toHaveText(/.{80,}/s);
    await abrirMenu(page);
    await expect(page.getByRole('link', { name: 'Inicia sesión para descargar' })).toBeVisible();
  }
});

test('guarda los bytes del EPUB y recupera el libro y el avance sin servidor', async ({ page }) => {
  const base = 'https://bookshelfprueba.supabase.co';
  const usuario = { id: 'd8df1425-312e-4f48-81db-1a92808385ed', email: 'lector@example.test', aud: 'authenticated', user_metadata: { full_name: 'Lector de prueba' } };
  await page.route('**/assets/supabase.config.json', route =>
    route.fulfill({ json: { url: base, publishableKey: 'sb_publishable_prueba_aislada' } }));
  await page.route(base + '/auth/v1/**', async route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({ headers, json: {
      access_token: 'token-de-prueba', refresh_token: 'refresh-de-prueba', expires_in: 3600,
      token_type: 'bearer', user: usuario,
    } });
  });
  await page.goto('/login');
  await page.locator('ion-input#email input').fill(usuario.email);
  await page.locator('ion-input#password input').fill('clave-de-prueba');
  await page.locator('ion-button.login-button').click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  await page.evaluate(async usuarioId => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('_ionicstorage');
      req.onupgradeneeded = () => req.result.createObjectStore('_ionickv');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction('_ionickv', 'readwrite');
    const prefijo = 'bookshelf_lector:' + usuarioId + ':';
    const libro = { libroId: 'lazarillo-de-tormes', titulo: 'Lazarillo de Tormes', autor: 'Anónimo', categoria: 'Novela' };
    const store = tx.objectStore('_ionickv');
    store.put([libro, { libroId: 'el-principito', titulo: 'El principito', autor: 'Antoine de Saint-Exupéry', categoria: 'Novela' }], prefijo + 'bookshelf_favorites');
    store.put([
      { ...libro, id: 'prestamo-1', fecha: '10 de diciembre', estado: 'Activo' },
      { libroId: 'miau', titulo: 'Miau', autor: 'Benito Pérez Galdós', id: 'prestamo-2', fecha: '9 de diciembre', estado: 'Por devolver' },
      { libroId: 'don-quijote-de-la-mancha', titulo: 'Don Quijote de la Mancha', autor: 'Miguel de Cervantes', id: 'prestamo-3', fecha: '1 de diciembre', fechaDevolucion: '2026-12-06T12:00:00.000Z', estado: 'Devuelto' }
    ], prefijo + 'bookshelf_offline_loans');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    });
  }, usuario.id);
  await page.goto('/tabs/favoritos');
  await expect(page.getByRole('button', { name: 'Abrir El principito' })).toHaveCount(0);
  await expect(page.getByText('Leer EPUB', { exact: true })).toHaveCount(0);
  const cards = page.locator('.celda-favorito');
  await expect(cards).toHaveCount(2);
  expect((await cards.nth(0).boundingBox())!.y).toBe((await cards.nth(1).boundingBox())!.y);
  await page.getByRole('button', { name: 'Opciones de Lazarillo de Tormes' }).click();
  await expect(page.getByRole('button', { name: 'Descargar ficha: Lazarillo de Tormes' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar de favoritos' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Quitar de favoritos' })).toBeHidden();
  const portada = page.getByRole('button', { name: 'Abrir Lazarillo de Tormes' });
  await expect.poll(() => portada.locator('img').evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await portada.tap();
  await mostrarControles(page);
  await page.getByRole('button', { name: 'Cerrar libro' }).click();
  await expect(page).toHaveURL(/\/tabs\/favoritos$/);
  await expect(cards.first().getByRole('button', { name: 'Abrir Lazarillo de Tormes' })).toBeVisible();
  await expect(cards.first().locator('.pie-favorito .book-category')).toHaveText('Novela');
  await expect(cards.first().getByText('Lazarillo de Tormes', { exact: true })).toHaveCount(0);
  await expect(cards.first().getByText('Anónimo', { exact: true })).toHaveCount(0);
  await page.goto('/tabs/prestamos');
  const activos = page.getByRole('region', { name: 'Mis libros', exact: true });
  const historia = page.getByRole('region', { name: 'Historial de préstamos' });
  const activo = activos.getByRole('article', { name: 'Lazarillo de Tormes' });
  const porDevolver = activos.getByRole('article', { name: 'Miau' });
  const devuelto = historia.getByRole('article', { name: 'Don Quijote de la Mancha' });
  await expect(activo).toContainText('Activo');
  await expect(activo).toContainText('Préstamo: 10 de diciembre');
  await expect(porDevolver).toContainText('Por devolver');
  expect((await activo.boundingBox())!.y).toBe((await porDevolver.boundingBox())!.y);
  await expect(devuelto).toContainText('Devuelto');
  await expect(devuelto).toContainText(/Devolución: 06\/12\/2026/);
  await expect(devuelto.getByRole('button')).toHaveCount(0);
  await porDevolver.getByRole('button', { name: 'Devolver Miau' }).click();
  await expect(historia.getByRole('article', { name: 'Miau' })).toContainText('Devuelto');
  await expect(porDevolver).toHaveCount(0);
  await activo.getByRole('link', { name: 'Abrir Lazarillo de Tormes' }).tap();
  await (await contenido(page)).getByRole('button').nth(2).click();
  await temas(page);
  await page.getByRole('button', { name: 'Aumentar letra' }).click();
  await cerrarPanel(page);
  await abrirMenu(page);
  await page.getByRole('button', { name: 'Descargar EPUB' }).click();
  await expect(page.getByRole('button', { name: 'Descargado' })).toBeDisabled();
  let intentos = 0;
  await page.route('**/*.epub', route => {
    intentos++;
    return route.abort('internetdisconnected');
  });
  await page.goto('/descargas');
  await page.getByRole('link', { name: 'Leer sin conexión: Lazarillo de Tormes' }).click();
  await mostrarControles(page);
  await expect(page.getByText(/Sección 3 de/)).toBeVisible();
  await expect(page.locator('article.texto')).toHaveCSS('font-size', '20px');
  await expect(page.locator('article.texto')).toHaveText(/.{80,}/s);
  expect(intentos).toBe(0);
  await page.getByRole('button', { name: 'Cerrar libro' }).click();
  await expect(page).toHaveURL(/\/descargas$/);
});

test('las páginas, el marcador y el modo oscuro sobreviven al cierre y a la reapertura', async ({ page }) => {
  await page.goto('/lectura/don-quijote-de-la-mancha');
  await (await contenido(page)).getByRole('button').nth(1).click();
  await expect(page.getByText(/Página 1 de (?:[2-9]|[1-9]\d+)/)).toBeVisible();
  const siguiente = page.getByRole('button', { name: 'Página siguiente' });
  await siguiente.click();
  await expect(page.getByText(/Página 2 de /)).toBeVisible();
  expect(await page.locator('.visor-lector').evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Guardar marcador' }).click();
  await expect(page.getByRole('button', { name: 'Guardar marcador' })).toHaveAttribute('aria-pressed', 'true');
  await siguiente.click();
  await expect(page.getByText(/Página 3 de /)).toBeVisible();
  await temas(page);
  await page.getByRole('button', { name: 'Aa Oscuro' }).click();
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
  await cerrarPanel(page);
  await page.getByRole('button', { name: 'Cerrar libro' }).click();
  await expect(page).toHaveURL(/\/tabs\/buscar$/);
  await expect(page.locator('.search-content')).toHaveCSS('--background', '#111315');
  await page.goto('/lectura/don-quijote-de-la-mancha');
  await mostrarControles(page);
  await expect(page.getByText(/Página 3 de /)).toBeVisible();
  await contenido(page);
  await page.getByRole('button', { name: 'Marcadores', exact: true }).click();
  await page.getByRole('list', { name: 'Marcadores del libro' }).getByRole('button', { name: /Pág\. 2/ }).click();
  await expect(page.getByText(/Página 2 de /)).toBeVisible();
  await page.reload();
  await mostrarControles(page);
  await expect(page.getByText(/Página 2 de /)).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
  await abrirMenu(page);
  await page.getByRole('button', { name: 'Buscar en el libro' }).click();
  await page.getByRole('searchbox', { name: 'Texto del libro' }).fill('Sancho');
  await expect(page.locator('.resultado-lector').first()).toContainText(/Sancho/i);
});

test('personaliza, cancela, confirma y restablece la letra y el color de BookShelf', async ({ page }) => {
  await page.goto('/lectura/miau');
  await (await contenido(page)).getByRole('button').nth(1).click();
  await temas(page);
  await page.getByRole('button', { name: 'Personalizar tema' }).click();
  await expect(page.getByRole('dialog', { name: 'Personalizar tema' })).toBeVisible();
  await expect(page.locator('.muestra-lectura p')).toHaveText(/.{40,}/s);
  const negritas = page.getByRole('switch', { name: 'En negritas' });
  await negritas.click();
  await expect(page.locator('.muestra-lectura')).toHaveClass(/muestra-negrita/);
  await page.getByRole('button', { name: 'Cancelar personalización' }).click();
  await expect(page.locator('.lector')).not.toHaveClass(/negrita/);
  await page.getByRole('button', { name: 'Personalizar tema' }).click();
  await negritas.click();
  await page.getByRole('switch', { name: 'Espaciado amplio' }).click();
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await expect(page.locator('.muestra-lectura')).toHaveAttribute('data-tono', 'sepia');
  await page.getByRole('button', { name: 'Aplicar personalización' }).click();
  await expect(page.locator('.lector')).toHaveClass(/negrita/);
  await expect(page.locator('.lector')).toHaveClass(/espaciado/);
  await expect(page.locator('.lector')).toHaveAttribute('data-tono', 'sepia');
  await cerrarPanel(page);
  await page.reload();
  await expect(page.locator('.lector')).toHaveClass(/espaciado/);
  await expect(page.locator('.lector')).toHaveAttribute('data-tono', 'sepia');
  await temas(page);
  await page.getByRole('button', { name: 'Personalizar tema' }).click();
  await page.getByRole('button', { name: 'Restablecer personalización' }).click();
  await page.getByRole('button', { name: 'Aplicar personalización' }).click();
  await expect(page.locator('.lector')).not.toHaveClass(/negrita|espaciado/);
  await expect(page.locator('.lector')).toHaveAttribute('data-tono', 'app');
});


test('oculta los controles y cambia el gesto o la fuente sin perder el lugar', async ({ page }) => {
  await page.goto('/lectura/miau');
  const visor = page.locator('.visor-lector');
  await expect(visor).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar libro' })).toBeHidden();
  await expect(page.locator('.numero-discreto')).toBeVisible();
  await visor.tap();
  await expect(page.getByRole('button', { name: 'Guardar marcador' })).toBeVisible();
  await visor.tap();
  await expect(page.getByRole('button', { name: 'Cerrar libro' })).toBeHidden();
  await (await contenido(page)).getByRole('button').nth(1).click();
  const swipe = (x: number, y: number) => visor.evaluate((element, { x, y }) => {
    const touch = (clientX: number, clientY: number) => new Touch({ identifier: 1, target: element, clientX, clientY });
    element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(160, 350)] }));
    element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [touch(160 + x, 350 + y)] }));
  }, { x, y });
  await swipe(-110, 0);
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  await temas(page);
  await page.getByRole('button', { name: /^Forma de pasar páginas/ }).click();
  await page.getByRole('button', { name: 'Páginas arriba y abajo', exact: true }).click();
  await cerrarPanel(page);
  await swipe(-110, 0);
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  await swipe(0, -110);
  await expect(page.getByText(/Página 3 de/)).toBeVisible();
  await temas(page);
  await page.getByRole('button', { name: /^Forma de pasar páginas/ }).click();
  await page.getByRole('button', { name: 'Desplazamiento continuo', exact: true }).click();
  await expect(visor).toHaveJSProperty('scrollLeft', 0);
  await expect.poll(() => visor.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Personalizar tema' }).click();
  await page.getByRole('button', { name: /^Tipo de letra/ }).click();
  await page.getByRole('button', { name: 'Monoespaciada', exact: true }).click();
  await expect(page.locator('.muestra-lectura')).toHaveCSS('font-family', /monospace/);
  await page.getByRole('button', { name: 'Aplicar personalización' }).click();
  await cerrarPanel(page);
  await expect(page.locator('article.texto')).toHaveCSS('font-family', /monospace/);
  await visor.evaluate(el => el.scrollTop += 120);
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).some(value => {
    try { return JSON.parse(value)?.desplazamiento === document.querySelector('.visor-lector')?.scrollTop; } catch { return false; }
  }))).toBe(true);
  const y = await visor.evaluate(el => el.scrollTop);
  await page.reload();
  await expect(page.locator('.lector')).toHaveAttribute('data-modo', 'continuo');
  await expect(visor).toHaveJSProperty('scrollTop', y);
  await expect(page.locator('article.texto')).toHaveCSS('font-family', /monospace/);
  await expect(page.getByRole('button', { name: 'Cerrar libro' })).toBeHidden();
});

test('el visor no enmarca el texto y el botón de cerrar conserva su foco visible', async ({ page }) => {
  await page.goto('/lectura/miau');
  const visor = page.locator('.visor-lector');
  await expect(visor.locator('article.texto')).toBeVisible();
  await visor.focus();
  await expect(visor).toBeFocused();
  await expect(visor).toHaveCSS('outline-style', 'none');
  await mostrarControles(page);
  await page.keyboard.press('Tab');
  const cerrar = page.getByRole('button', { name: 'Cerrar libro' });
  await cerrar.focus();
  await expect(cerrar).toHaveCSS('outline-style', 'solid');
});

test('Contenido reúne capítulos, varios marcadores y resaltados guardados', async ({ page }) => {
  await page.goto('/lectura/don-quijote-de-la-mancha');
  const capitulos = await contenido(page);
  const dialogo = page.getByRole('dialog', { name: 'Contenido' });
  await expect(dialogo.getByRole('button', { name: 'Capítulos' })).toHaveAttribute('aria-pressed', 'true');
  await dialogo.getByRole('button', { name: 'Marcadores' }).click();
  await expect(dialogo.getByText(/Todavía no tienes marcadores/)).toBeVisible();
  await dialogo.getByRole('button', { name: 'Resaltados' }).click();
  await expect(dialogo.getByText(/Todavía no tienes resaltados/)).toBeVisible();
  await dialogo.getByRole('button', { name: 'Capítulos' }).click();
  await capitulos.getByRole('button').nth(1).click();

  const marcador = page.getByRole('button', { name: 'Guardar marcador' });
  await marcador.click();
  await page.getByRole('button', { name: 'Página siguiente' }).click();
  await marcador.click();
  const visor = page.locator('.visor-lector');
  const seleccion = await visor.locator('.texto').evaluate(element => {
    const lector = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (lector.nextNode()) {
      const nodo = lector.currentNode as Text;
      const inicio = nodo.data.search(/\S/);
      if (inicio === -1 || nodo.length - inicio < 22) continue;
      const rango = document.createRange();
      rango.setStart(nodo, inicio);
      rango.setEnd(nodo, inicio + 20);
      const activa = document.getSelection();
      activa?.removeAllRanges();
      activa?.addRange(rango);
      return rango.toString().trim();
    }
    throw new Error('No se encontró un fragmento de prueba');
  });
  await page.getByRole('button', { name: 'Resaltar', exact: true }).click();
  await expect(visor.locator('mark')).toHaveText(seleccion);
  await page.reload();

  await contenido(page);
  await dialogo.getByRole('button', { name: 'Marcadores' }).click();
  const marcas = dialogo.getByRole('list', { name: 'Marcadores del libro' });
  await expect(marcas.getByRole('listitem')).toHaveCount(2);
  await marcas.getByRole('button', { name: 'Quitar marcador' }).first().click();
  await expect(marcas.getByRole('listitem')).toHaveCount(1);
  await dialogo.getByRole('button', { name: 'Resaltados' }).click();
  const resaltados = dialogo.getByRole('list', { name: 'Resaltados del libro' });
  await resaltados.getByText(seleccion, { exact: true }).click();
  await expect(dialogo).toBeHidden();
  await expect(visor.locator('mark')).toHaveText(seleccion);
  await contenido(page);
  await dialogo.getByRole('button', { name: 'Resaltados' }).click();
  await resaltados.getByRole('button', { name: 'Quitar resaltado' }).click();
  await expect(dialogo.getByText(/Todavía no tienes resaltados/)).toBeVisible();
  await expect(visor.locator('mark')).toHaveCount(0);
});
