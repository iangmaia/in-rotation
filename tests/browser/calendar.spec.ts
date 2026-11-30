import { expect, test } from './fixtures.ts';

test('saving a suggestion moves it into My calendar', async ({ page }) => {
  await page.goto('/concerts');
  const suggested = page.getByRole('region', { name: 'Suggested' });
  const mine = page.getByRole('region', { name: 'My calendar' });
  await expect(mine.getByText('No shows saved yet.', { exact: false })).toBeVisible();
  await suggested.locator('.concert').filter({ hasText: 'Nala Sinephro' }).getByRole('button', { name: 'Save' }).click();
  await expect(mine.locator('.concert').filter({ hasText: 'Nala Sinephro' })).toBeVisible();
  await expect(suggested.getByText('Nala Sinephro')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'My calendar' }).locator('.concert').filter({ hasText: 'Nala Sinephro' })).toBeVisible();
});

test('hiding a suggestion removes it', async ({ page }) => {
  await page.goto('/concerts');
  const suggested = page.getByRole('region', { name: 'Suggested' });
  await suggested.locator('.concert').filter({ hasText: 'Record Fair' }).getByRole('button', { name: 'Hide' }).click();
  await expect(suggested.getByText('Record Fair')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Suggested' }).getByText('Hermeto Pascoal')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Suggested' }).getByText('Record Fair')).toHaveCount(0);
});

test('adding a show with a date and no time makes an all-day event', async ({ page }) => {
  await page.goto('/concerts');
  await page.getByRole('button', { name: 'Add a show' }).click();
  await page.getByLabel('Artists or title').fill('Moacir Santos');
  await page.getByLabel('Date').fill('2027-03-14');
  await page.getByLabel('Venue').fill('Bimhuis');
  await page.getByRole('button', { name: 'Save show' }).click();
  const row = page.getByRole('region', { name: 'My calendar' }).locator('.concert').filter({ hasText: 'Moacir Santos' });
  await expect(row).toBeVisible();
  await expect(row.locator('.concert-day')).toHaveText('14');
  await expect(row.locator('.concert-time')).toHaveCount(0);
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
});

test('the calendar can be downloaded and subscribed to', async ({ page }) => {
  await page.goto('/concerts');
  await expect(page.getByRole('link', { name: 'Download .ics' })).toHaveAttribute('href', '/api/owner/calendar.ics');
  await page.getByRole('button', { name: 'Subscribe' }).click();
  const field = page.getByLabel('Subscribe link');
  await expect(field).toHaveValue(/\/api\/calendar\.ics\?token=[\w-]{43}$/);
  const first = await field.inputValue();
  await page.getByRole('button', { name: 'New link' }).click();
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(field).not.toHaveValue(first);
});

test.describe('as a visitor', () => {
  test.use({ visitor: true });
  test('there are no owner controls and no private calendar', async ({ page }) => {
    await page.goto('/concerts');
    await expect(page.getByRole('region', { name: 'Suggested' }).getByText('Nala Sinephro')).toBeVisible();
    await expect(page.getByRole('region', { name: 'My calendar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Hide' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a show' })).toHaveCount(0);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Owner sign in' })).toHaveAttribute('href', '/owner');
  });
});

test('the owner page confirms sign-in and goes to concerts', async ({ page }) => {
  await page.goto('/owner');
  await expect(page).toHaveURL(/\/concerts$/);
  await expect(page.getByRole('region', { name: 'My calendar' })).toBeVisible();
});
