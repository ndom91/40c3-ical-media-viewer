import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Pixel 7'], launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
    },
    { name: 'webkit', use: devices['iPhone 14'] },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 412, height: 800 } } },
  ],
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173' },
})
