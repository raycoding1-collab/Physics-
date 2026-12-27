import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  // Software rendering is slow, so give it time and avoid running pages side by side.
  timeout: 240_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 640, height: 400 },
    launchOptions: process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : {},
  },
  webServer: { command: 'npx vite --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false },
});
