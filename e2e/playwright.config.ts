// End-to-end runs (tests plan T04): a real API, PostgreSQL, Redis and a mail catcher started by
// .github/workflows/e2e.yml, the built dashboard on DASHBOARD_URL, driven in Chromium. Strict: no
// retries, so a flaky step fails the run.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  retries: 0,
  workers: 1,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  use: {
    baseURL: process.env.DASHBOARD_URL || 'http://127.0.0.1:4173',
    locale: 'ar-EG',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
