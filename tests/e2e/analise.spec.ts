import { expect, test } from '@playwright/test'

test('páginas de análise renderizam', async ({ page }) => {
  const alvos = [
    { url: '/planos/analise', titulo: 'Plano por mês' },
    { url: '/contas/analise', titulo: 'Saldo por conta' },
    { url: '/gastos/analise', titulo: 'Gastos por plano' },
    { url: '/rendimentos/analise', titulo: 'Rendimento por plano' },
  ]

  for (const alvo of alvos) {
    await page.goto(alvo.url)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('h2', { hasText: alvo.titulo })).toBeVisible({ timeout: 15_000 })
  }
})
