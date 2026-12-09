import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
  },
  webServer: [
    {
      command: 'npx serve -l 3000 .',
      port: 3000,
      reuseExistingServer: true,
    },
    {
      command: 'node supabase/mock/server.mjs',
      port: 54329,
      reuseExistingServer: true,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'iphone',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
    },
  ],
});
