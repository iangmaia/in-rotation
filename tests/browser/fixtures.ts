import { test as base, expect } from '@playwright/test';

/** Each test gets its own seeded database on the fixture server; `empty` and `visitor` options change the data and the role. */
export const test = base.extend<{ dataset: string; visitor: boolean }>({
  dataset: ['seeded', { option: true }],
  visitor: [false, { option: true }],
  page: async ({ page, dataset, visitor }, use, testInfo) => {
    const name = dataset === 'empty' ? 'empty' : `${testInfo.project.name}:${testInfo.titlePath.join(' › ')}`;
    await page.setExtraHTTPHeaders({ 'x-sleeve-notes-fixture': name, ...(visitor ? { 'x-sleeve-notes-visitor': '1' } : {}) });
    await use(page);
  },
});
export { expect };

export async function noHorizontalScroll(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
