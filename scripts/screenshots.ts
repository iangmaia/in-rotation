// Captures pages from a running fixture server: SLEEVE_NOTES_FIXTURES=1 PORT=5175 npm run dev,
// then node --import tsx scripts/screenshots.ts [paths...]. Writes artifacts/<page>-<device>-<theme>.png.
import { chromium, devices } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5175';
const paths = process.argv.slice(2).length ? process.argv.slice(2) : ['/'];
const browser = await chromium.launch();
for (const [device, options] of [['desktop', { viewport: { width: 1280, height: 1100 } }], ['mobile', { ...devices['iPhone 13'] }]] as const) {
  for (const theme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ ...options, colorScheme: theme, extraHTTPHeaders: { 'x-sleeve-notes-fixture': 'screenshots' } });
    const page = await context.newPage();
    for (const path of paths) {
      await page.goto(base + path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const name = path === '/' ? 'feed' : path.replace(/^\//, '').replace(/\//g, '-');
      await page.screenshot({ path: `artifacts/${name}-${device}-${theme}.png`, fullPage: true });
    }
    await context.close();
  }
}
await browser.close();
