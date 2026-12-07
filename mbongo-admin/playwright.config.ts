import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/integration/**',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  use: { baseURL: 'http://127.0.0.1:3107', browserName: 'chromium', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev -- --hostname 127.0.0.1 --port 3107',
    url: 'http://127.0.0.1:3107',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { BACKEND_API_URL: 'http://127.0.0.1:3999', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3999', BACKOFFICE_WEB_ORIGIN: 'http://127.0.0.1:3107', TOLL_BACKEND_API_URL: 'http://127.0.0.1:3999', TOLL_WEB_ORIGIN: 'http://127.0.0.1:3107' },
  },
});
