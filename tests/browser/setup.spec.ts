import { expect, noHorizontalScroll, test } from './fixtures.ts';

test('the setup page walks through six steps and links to the fork', async ({ page }) => {
  await page.goto('/make-your-own');
  await expect(page.getByRole('heading', { name: 'Make your own music feed', level: 1 })).toBeVisible();
  await expect(page.locator('.steps > li')).toHaveCount(6);
  await expect(page.getByRole('link', { name: /Fork on GitHub/ })).toHaveAttribute('href', 'https://github.com/iangmaia/sleeve-notes/fork');
  await expect(page.getByText('my-feed.config.ts').first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'LASTFM_API_KEY' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy prompt' })).toBeVisible();
  await noHorizontalScroll(page);
});

test('a copy still showing the reference feed says so', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByRole('note');
  await expect(banner).toContainText('This copy still shows the reference feed.');
  await banner.getByRole('link', { name: 'Make it yours' }).click();
  await expect(page).toHaveURL(/\/make-your-own$/);
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('external links add no visible space before punctuation', async ({ page }) => {
  await page.goto('/make-your-own');
  const step = page.locator('.steps > li').nth(1).locator('p').first();
  const visible = await step.evaluate(element => {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.sr-only').forEach(node => node.remove());
    return clone.textContent;
  });
  expect(visible).toContain('Spacefast, create a Space');
});
