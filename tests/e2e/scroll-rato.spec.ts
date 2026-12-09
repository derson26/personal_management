import { expect, test } from './ajudantes'

// A roda do rato por cima do conteúdo (cartões) tem de deslizar a página: os
// cartões não podem ser contentores de scroll que «prendem» a roda.
test('a roda do rato desliza a página com o rato no centro do conteúdo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50', tipo_de_conta: 'Ordem' }
    for (let i = 0; i < 12; i++) await window.__db!.criar('contas', { ...base, valor: 1000, nome: `Conta ${i}` })
  })
  await page.goto('/contas')
  await expect(page.getByTestId('conta')).toHaveCount(12)

  // O ponto ao centro do ecrã está dentro do conteúdo (cartão ou painel).
  const dentroDeCartao = await page.evaluate(
    () => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.cartao, .painel'),
  )
  expect(dentroDeCartao).toBe(true)

  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.mouse.move(640, 300)
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
})
