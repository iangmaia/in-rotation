import { expect, noHorizontalScroll, test } from './fixtures.ts';

test('the wishlist shows Bandcamp and Discogs records and filters them', async ({ page }) => {
  await page.goto('/wishlist');
  await expect(page.getByRole('heading', { name: 'Wishlist', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wishlist', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('2 records')).toBeVisible();
  await expect(page.getByText('Alive Today')).toBeVisible();
  await expect(page.getByText('Os Afro-Sambas')).toBeVisible();
  await page.getByRole('button', { name: 'Discogs' }).click();
  await expect(page.getByText('Os Afro-Sambas')).toBeVisible();
  await expect(page.getByText('Alive Today')).toHaveCount(0);
  await expect(page.getByText('1 record', { exact: true })).toBeVisible();
  await noHorizontalScroll(page);
});

test('concerts are grouped by month and all-day events show no time', async ({ page }) => {
  await page.goto('/concerts');
  await expect(page.getByRole('heading', { name: 'Concerts', level: 1 })).toBeVisible();
  const suggested = page.getByRole('region', { name: 'Suggested' });
  await expect(suggested.getByRole('heading', { level: 3 }).first()).toHaveText(/^[A-Z][a-z]+ \d{4}$/);
  const hermeto = suggested.locator('.concert').filter({ hasText: 'Hermeto Pascoal' });
  await expect(hermeto.locator('.concert-time')).toHaveCount(0);
  await expect(hermeto.getByText('TivoliVredenburg · Utrecht, NL')).toBeVisible();
  const nala = suggested.locator('.concert').filter({ hasText: 'Nala Sinephro' });
  await expect(nala.locator('.concert-time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(nala.getByRole('link', { name: /Tickets/ })).toHaveAttribute('target', '_blank');
  await noHorizontalScroll(page);
});
