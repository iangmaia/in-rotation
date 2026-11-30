import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the dev server in fixture mode on its own port: seeded data, no network.
export default defineConfig({
  testDir: './tests/browser', timeout: 60_000, expect: { timeout: 10_000 },
  use: { baseURL: 'http://127.0.0.1:5174', trace: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {} },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1365, height: 1000 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: { command: 'SLEEVE_NOTES_FIXTURES=1 PORT=5174 npm run dev', url: 'http://127.0.0.1:5174', reuseExistingServer: false },
});
