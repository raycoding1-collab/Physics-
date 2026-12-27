import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  // Software rendering is slow, so give it time and never run more than two pages at once.
  timeout: 240_000,
  workers: 2,
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 480, height: 320 },
    launchOptions: process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : {},
  },
  webServer: { command: 'npx vite --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false },
});
