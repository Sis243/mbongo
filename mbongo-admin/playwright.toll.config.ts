import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/integration', workers: 1, timeout: 90_000,
  use: { baseURL: 'http://127.0.0.1:3107', browserName: 'chromium', viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node -r ./node_modules/ts-node/register/transpile-only test/toll-access.postgres.ts',
      cwd: '../mbongo-backend', url: 'http://127.0.0.1:3999/qa-health', timeout: 120_000,
      env: { NODE_ENV: 'test', QA_SERVE: 'true', QA_DATABASE_URL: process.env.QA_DATABASE_URL ?? '' },
    },
    {
      command: 'npm run dev -- --hostname 127.0.0.1 --port 3107', url: 'http://127.0.0.1:3107', timeout: 120_000,
      env: { BACKEND_API_URL: 'http://127.0.0.1:3999', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3999',
        BACKOFFICE_WEB_ORIGIN: 'http://127.0.0.1:3107', TOLL_BACKEND_API_URL: 'http://127.0.0.1:3999',
        TOLL_WEB_ORIGIN: 'http://127.0.0.1:3107', NEXT_PUBLIC_TOLL_PLATFORM_ENABLED: 'true' },
    },
  ],
});
