import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 1,
  // Limita o paralelismo para evitar contenção de recursos no teste de
  // sincronização (vários browsers em simultâneo).
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    // Microfone simulado (um apito), para gravar mensagens de voz; o Chromium headless
    // reduzido do CI não tem a janela de autorização, por isso também é simulada.
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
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
    // Conta admin dos testes (ver tests/e2e/admin.spec.ts).
    env: { PM_ADMIN_EMAILS: 'admin-e2e@teste.pt' },
  },
})
