import { expect, test } from './ajudantes'

test('ações: por ordem alfabética e pesquisa por nome do ativo, ISIN ou estratégia', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const conta = await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', valor: 0, iban_id: 'PT01', nome: 'Corretora',
    })
    const acoes = [
      { nome: 'Zebra SA', tipo: 'Ação', isin: 'US0000000001', estrategia: 'Manter' },
      { nome: 'apple', tipo: 'ETF', isin: 'IE00B4L5Y983', estrategia: null },
      { nome: 'Microsoft', tipo: 'Ação', isin: null, estrategia: 'Acumular' },
    ]
    for (const a of acoes) {
      await db.criar('posicoes-investimento', { id_conta: conta.id_conta, ticker: a.nome, industria: 'Tecnologia', quantidade: 1, ...a })
    }
  })
  await page.goto('/contas')
  const corretora = page.locator('li.item', { hasText: 'Corretora' }).first()
  await corretora.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()

  const acoes = page.getByTestId('acao')
  await expect(acoes).toHaveCount(3)
  await expect(acoes.nth(0)).toContainText('apple')
  await expect(acoes.nth(1)).toContainText('Microsoft')
  await expect(acoes.nth(2)).toContainText('Zebra SA')

  const pesquisa = page.getByTestId('pesquisa-acoes')
  // Parte do nome do ativo, sem maiúsculas.
  await pesquisa.fill('APP')
  await expect(acoes).toHaveCount(1)
  await expect(acoes.first()).toContainText('apple')
  await pesquisa.fill('s')
  await expect(acoes).toHaveCount(2)
  // O tipo de produto já não conta.
  await pesquisa.fill('etf')
  await expect(acoes).toHaveCount(0)

  await pesquisa.fill('US000')
  await expect(acoes).toHaveCount(1)
  await expect(acoes.first()).toContainText('Zebra SA')

  await pesquisa.fill('acumular')
  await expect(acoes).toHaveCount(1)
  await expect(acoes.first()).toContainText('Microsoft')

  await pesquisa.fill('nada')
  await expect(acoes).toHaveCount(0)
  await expect(page.getByTestId('acoes-sem-resultados')).toBeVisible()

  await page.getByRole('button', { name: 'Limpar' }).click()
  await expect(acoes).toHaveCount(3)
})
