// @ts-check
const { defineConfig, devices } = require('@playwright/test');
const { defineBddConfig } = require('playwright-bdd');

require('dotenv').config();

const testDir = defineBddConfig({
  features: 'tests/features/**/*.feature',
  steps: [
    'tests/common/fixtures.js',
    'tests/common/steps/*.js',
    'tests/features/**/steps/*.js',
  ],
});

module.exports = defineConfig({
  testDir,
  timeout: 120000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // En CI : rapport JUnit en plus, lu par GitLab (onglet Tests du pipeline).
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }], ['line']]
    : 'html',
  use: {
    trace: 'on',
    screenshot: 'on',
    headless: !!process.env.CI,
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1920, height: 1080 },
      },
    },
  ],
});
