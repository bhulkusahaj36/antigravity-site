// UI tests for bhulku.com.
//
// Which site is tested:
//   LOCAL_SERVER=1  -> this checkout's files, served by serve.js (API from the live site)
//   BASE_URL=...    -> any deployed site (defaults to https://www.bhulku.com)
// VERCEL_BYPASS lets the tests open protected Vercel preview deployments.
const { defineConfig, devices } = require('@playwright/test');

const local = !!process.env.LOCAL_SERVER;
const PORT = 4173;
const baseURL = local ? `http://localhost:${PORT}` : (process.env.BASE_URL || 'https://www.bhulku.com');
const extraHTTPHeaders = !local && process.env.VERCEL_BYPASS
  ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS, 'x-vercel-set-bypass-cookie': 'true' }
  : undefined;

module.exports = defineConfig({
  testDir: '.',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 4 : undefined,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]]
    : [['list'], ['html', { open: 'never' }]],
  webServer: local
    ? { command: `node serve.js ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: true, timeout: 30_000 }
    : undefined,
  use: {
    baseURL,
    extraHTTPHeaders,
    locale: 'gu-IN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 740, height: 1000 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    // Real Safari engine at iPhone size: most visitors read on iPhones
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
});
