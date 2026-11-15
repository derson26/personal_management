import { expect, test } from './ajudantes'

test('análise dos planos: vertical, com reforços, poupança atual e totais das contas', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 100000, nome: 'Ordem' })
    await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      valor: 50000,
      nome: 'Poupança',
    })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    const perc = await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: ordem.id_conta,
      ...base,
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
    })
    await db.atualizar('percentagens-plano', perc.id_percentagem_plano, {
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
      reforco_necessidade: 5000,
    })
    await db.criar('gastos', {
      mes_ano: '11-2026',
      id_conta: ordem.id_conta,
      ...base,
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Outros',
      valor: 10000,
      descricao: 'Compras',
    })
  })

  await page.goto('/planos/analise')
  const plano = page.getByTestId('analise-plano')
  await expect(plano).toHaveCount(1)
  await expect(plano.getByTestId('analise-rendimentos')).toContainText('1000,00')
  await expect(plano.getByTestId('analise-reforcos')).toContainText('50,00')
  await expect(plano.getByTestId('analise-gastos')).toContainText('100,00')
  await expect(plano.getByTestId('analise-saldo')).toContainText('950,00')
  await expect(plano.getByTestId('analise-poupanca')).toContainText('200,00')

  const atual = page.getByTestId('analise-atual')
  await expect(atual.getByTestId('analise-poupanca-atual')).toContainText('500,00')
  // Ordem: 1000 € + 1000 € de salário − 100 € de gasto.
  await expect(atual.getByTestId('analise-contas-ordem')).toContainText('1900,00')
  await expect(atual.getByTestId('analise-contas-poupanca')).toContainText('500,00')
  // Total: poupança atual (500 €) + contas à Ordem (1900 €).
  await expect(atual.getByTestId('analise-total-atual')).toContainText('2400,00')

  // Sem bloco «Total dos planos».
  await expect(page.getByTestId('analise-total')).toHaveCount(0)

  // Na vertical: as linhas ficam umas por baixo das outras e a página não ganha scroll horizontal.
  const caixas = await plano.locator('.bloco__linha').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
  for (let i = 1; i < caixas.length; i++) expect(caixas[i]!).toBeGreaterThan(caixas[i - 1]!)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
