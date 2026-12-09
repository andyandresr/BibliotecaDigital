import { expect, test } from '@playwright/test';

test('abre BookShelf y permite explorar la biblioteca', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'BookShelf', exact: true })).toBeVisible();
  await page.locator('ion-button.start-button').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('ion-button.guest-button').click();
  await expect(page).toHaveURL(/\/tabs\/inicio$/);
  await expect(page.locator('ion-tab-button[tab="buscar"]')).toBeVisible();
  await page.locator('ion-tab-button[tab="buscar"]').click();
  await expect(page).toHaveURL(/\/tabs\/buscar$/);
  await page.getByText('Compartir libros', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compartir libros' })).toBeVisible();
  await expect(page.getByText('Esta función está disponible en la aplicación Android.')).toBeVisible();
});
