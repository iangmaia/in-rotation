import { expect, noHorizontalScroll, test } from './fixtures.ts';

test('the feed shows posts, releases, listening and now playing', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'sleeve notes home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Feed', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Test pressings came back today.')).toBeVisible();
  await expect(page.getByText('Home Recordings')).toBeVisible();
  await expect(page.locator('.entry-release').filter({ hasText: 'Home Recordings' }).getByText(/^Out \d+ \w+/)).toBeVisible();
  await expect(page.locator('.entry-listen').getByText('5 tracks')).toBeVisible();
  const nowPlaying = page.getByRole('region', { name: 'Now playing' });
  await expect(nowPlaying.getByText('Blue Nile')).toBeVisible();
  await expect(nowPlaying.getByText('Journey in Satchidananda — Alice Coltrane')).toBeVisible();
  await expect(page.getByText('Added to wishlist').first()).toBeVisible();
  await expect(page.getByText('Bought')).toBeVisible();
});

test('the Releases toggle hides posts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Test pressings came back today.')).toBeVisible();
  await page.getByRole('button', { name: 'Releases' }).click();
  await expect(page.getByRole('button', { name: 'Releases' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Home Recordings')).toBeVisible();
  await expect(page.getByText('Test pressings came back today.')).toHaveCount(0);
});

test('dark theme persists across a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(paper).toBe('rgb(18, 18, 17)');
});

test('external links open in a new tab and say so', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('.entry-post a.entry-source').first();
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link.locator('.sr-only')).toHaveText('(opens in new tab)');
});

test('the footer names the enabled sources and offers a copy', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByText(/^From .*Bandcamp.*Not affiliated\.$/)).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Make your own music feed on Spacefast →' })).toHaveAttribute('href', '/make-your-own');
});

test('no horizontal scroll', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Test pressings came back today.')).toBeVisible();
  await noHorizontalScroll(page);
});

test.describe('with no data', () => {
  test.use({ dataset: 'empty' });
  test('the empty feed points to setup', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Nothing here yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add your sources to fill it.' })).toHaveAttribute('href', '/make-your-own');
  });
});

test('a small cover without art is an empty frame, not clipped text', async ({ page }) => {
  await page.goto('/');
  const frame = page.getByRole('region', { name: 'Now playing' }).locator('.cover');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveText('');
});
