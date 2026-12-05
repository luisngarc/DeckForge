import { defineConfig, devices } from '@playwright/test'
const testOrigin = process.env.DECKFORGE_TEST_URL || 'http://localhost:43179'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90000,
  expect: { timeout: 12000 },
  fullyParallel: true,
  workers: 2,
  use: { baseURL: testOrigin, trace: 'retain-on-failure' },
  webServer: process.env.DECKFORGE_TEST_URL
    ? undefined
    : {
        command: 'npm run preview -- --port 43179 --strictPort',
        url: 'http://localhost:43179',
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } },
  ],
})
