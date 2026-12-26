import { expect, test } from '@playwright/test'
import { esperarDados, novaConta } from './ajudantes'

/** Conta admin dos testes (PM_ADMIN_EMAILS no playwright.config.ts). */
const ADMIN = { email: 'admin-e2e@teste.pt', password: 'password-de-teste', dispositivo: 'Playwright' }

test('sem sessão ou sem ser admin, a ficha técnica não aparece nem abre', async ({ page }) => {
  await page.goto('/informacao')
  await expect(page.getByTestId('como-utilizar')).toBeVisible()
  await expect(page.getByTestId('botao-ficha-tecnica')).toHaveCount(0)
  await page.goto('/ficha-tecnica')
  await expect(page).toHaveURL(/\/entrar$/)

  await novaConta(page)
  await page.goto('/informacao')
  await expect(page.getByTestId('como-utilizar')).toBeVisible()
  await expect(page.getByTestId('botao-ficha-tecnica')).toHaveCount(0)
  await page.goto('/ficha-tecnica')
  await expect(page).toHaveURL(/\/$/)
})

test('o admin abre a ficha técnica pela Informação', async ({ page }) => {
  const registo = await page.request.post('/api/conta/registar', { data: { ...ADMIN, nome: 'Admin' } })
  if (!registo.ok()) expect((await page.request.post('/api/conta/entrar', { data: ADMIN })).ok()).toBe(true)
  await page.goto('/')
  await esperarDados(page)

  await page.goto('/informacao')
  await page.getByTestId('botao-ficha-tecnica').click()
  await expect(page).toHaveURL(/\/ficha-tecnica$/)
  await expect(page.getByTestId('painel-cabecalho')).toContainText('Ficha Técnica')
  await expect(page.locator('[data-testid^="ficha-"].cartao')).toHaveCount(13)
  await expect(page.getByTestId('ficha-interface')).toContainText(/Vue \d/)
  await expect(page.getByTestId('ficha-chamadas')).toContainText('WebRTC')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  if (process.env.PM_FOTO) await page.screenshot({ path: `${process.env.PM_FOTO}-${page.viewportSize()!.width}.png`, fullPage: true })

  await page.getByTestId('ficha-voltar').click()
  await expect(page).toHaveURL(/\/informacao$/)
})
