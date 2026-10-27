import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 1,
  // Limita o paralelismo para evitar contenção de recursos no teste P2P (WebRTC),
  // que ficava flaky quando os 3 projetos corriam em simultâneo.
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 375, height: 667 } } },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
