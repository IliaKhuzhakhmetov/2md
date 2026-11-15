import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/ui',
  timeout: 15000,
  retries: 0,
  use: { browserName: 'chromium', viewport: { width: 480, height: 720 }, headless: true },
  outputDir: 'outputs/playwright',
  reporter: 'list',
});
