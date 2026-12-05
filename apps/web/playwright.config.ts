import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:3000',
    channel: process.platform === 'win32' ? 'chrome' : undefined,
    headless: true,
  },
  webServer: [
    {
      command: 'node ../server/dist/index.js',
      url: 'http://127.0.0.1:4000/health',
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: '4000',
        CLIENT_ORIGIN: 'http://localhost:3000,http://127.0.0.1:3000',
      },
    },
    {
      command: 'pnpm start',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
