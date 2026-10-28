import { expect, test } from '@playwright/test'

test('muda a língua através do menu e persiste', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // Por omissão, português: o <html lang> e a marca estão em pt.
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt')
  await expect(page.locator('.topo__marca')).toContainText('Gestão financeira pessoal')

  // Abre o menu e o sub-menu de idioma.
  await page.locator('.topo__botao').click()
  await page.getByRole('button', { name: 'Idioma' }).click()
  await page.getByRole('button', { name: 'English' }).click()

  // A interface muda para inglês (Painel -> Dashboard) e o <html lang> acompanha.
  await expect(page.locator('.menu')).toContainText('Dashboard')
  await expect(page.locator('.topo__marca')).toContainText('Personal finance management')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  // A escolha persiste num recarregamento.
  await page.reload()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.topo__marca')).toContainText('Personal finance management')
})
