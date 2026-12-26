import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/**
 * Gera as imagens do guia «passo a passo» da página Informação
 * (`npm run guia:imagens`): percorre a app como um utilizador novo e grava as
 * capturas em `public/guia/`. Não faz parte dos testes e2e.
 */
export default defineConfig({
  ...base,
  testDir: './scripts/guia',
  retries: 0,
  workers: 1,
  timeout: 180_000,
  projects: [{ name: 'guia', use: { viewport: { width: 390, height: 760 }, deviceScaleFactor: 1.5, locale: 'pt-PT' } }],
  use: {
    ...base.use,
    // Datas e meses em português nos campos (ex.: 29/11/2026).
    launchOptions: {
      args: ['--lang=pt-PT', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
      env: { ...process.env, LANG: 'pt_PT.UTF-8', LANGUAGE: 'pt_PT:pt' },
      ...(process.env.PM_CHROMIUM ? { executablePath: process.env.PM_CHROMIUM } : {}),
    },
  },
})
