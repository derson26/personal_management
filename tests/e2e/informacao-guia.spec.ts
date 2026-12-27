import { expect, test } from '@playwright/test'

// Sem sessão: a Informação é a primeira página que a pessoa vê.
test('Informação: cada item de «Como utilizar» abre o passo a passo com imagens', async ({ page }) => {
  await page.goto('/informacao')
  const lista = page.getByTestId('como-utilizar')
  await expect(lista.locator('> li')).toHaveCount(7)
  await expect(lista.getByRole('button', { name: /Ver passo a passo/ })).toHaveCount(7)

  for (const [id, total] of [['login', 5], ['contas', 3], ['plano', 2], ['rendimentos', 2], ['gastos', 3], ['desafio', 3], ['mensagens', 5]] as const) {
    await page.getByTestId(`ver-passos-${id}`).click()
    const guia = page.getByTestId('guia-passos')
    await expect(guia).toBeVisible()
    await expect(guia.getByTestId('guia-passo')).toHaveCount(total)
    // Todas as imagens existem e carregam.
    for (const img of await guia.locator('img').all()) {
      await img.scrollIntoViewIfNeeded()
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    }
    await page.keyboard.press('Escape')
    await expect(guia).toHaveCount(0)
  }

  // Também fecha no botão Fechar e ao tocar fora.
  await page.getByTestId('ver-passos-login').click()
  await expect(page.getByTestId('guia-passos')).toContainText('Criar o login')
  await expect(page.getByTestId('guia-passos')).toContainText('Passo 1 de 5')
  await page.getByTestId('guia-passos').locator('.acoes button', { hasText: 'Fechar' }).click()
  await expect(page.getByTestId('guia-passos')).toHaveCount(0)
  await page.getByTestId('ver-passos-plano').click()
  await page.mouse.click(5, 5)
  await expect(page.getByTestId('guia-passos')).toHaveCount(0)
})
