import { expect, test } from './ajudantes'

test('Rendimentos, Gastos (páginas e Análises) e Contas: os indicadores ficam num só cartão', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem', valor: 0 })
    await db.criar('contas', { ...base, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', iban_id: 'PT51', nome: 'Poupança', valor: 30000, id_conta_mae: ordem.id_conta })
    await db.criar('planos', { ...base, mes_ano: '12-2026' })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', { ...base, mes_ano: '12-2026', id_conta: ordem.id_conta, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Salário' })
    await db.criar('gastos', { ...base, mes_ano: '12-2026', id_conta: ordem.id_conta, tipo_de_gasto: 'Necessidade', subtipo: 'Alimentação', valor: 20000, descricao: 'Mercado' })
  })

  await page.goto('/rendimentos')
  const rend = page.locator('.painel-indicador')
  await expect(rend).toHaveCount(1)
  for (const id of ['total-rendimento', 'necessidade', 'lazer', 'poupanca']) {
    await expect(rend.getByTestId(`painel-indicador-${id}`)).toBeVisible()
  }
  await expect(rend.getByTestId('painel-indicador-necessidade')).toContainText('500,00')
  await page.screenshot({ path: process.env.PM_CAPTURAS ? `${process.env.PM_CAPTURAS}/rendimentos.png` : undefined, fullPage: false })

  await page.goto('/gastos')
  const gas = page.locator('.painel-indicador')
  await expect(gas).toHaveCount(1)
  await expect(gas.getByTestId('painel-indicador-total-gasto')).toContainText('200,00')
  await expect(gas.getByTestId('painel-indicador-necessidade')).toContainText('200,00')
  await expect(gas.getByTestId('painel-indicador-lazer')).toBeVisible()
  await page.screenshot({ path: process.env.PM_CAPTURAS ? `${process.env.PM_CAPTURAS}/gastos.png` : undefined })

  // As Análises de Rendimentos e de Gastos também (com o detalhe completo).
  await page.goto('/rendimentos/analise')
  const rendAnalise = page.locator('.painel-indicador')
  await expect(rendAnalise).toHaveCount(1)
  for (const id of ['total-rendimento', 'necessidade', 'lazer', 'poupanca']) {
    await expect(rendAnalise.getByTestId(`painel-indicador-${id}`)).toBeVisible()
  }
  await page.screenshot({ path: process.env.PM_CAPTURAS ? `${process.env.PM_CAPTURAS}/rendimentos-analise.png` : undefined })

  await page.goto('/gastos/analise')
  const gasAnalise = page.locator('.painel-indicador')
  await expect(gasAnalise).toHaveCount(1)
  await expect(gasAnalise.getByTestId('painel-indicador-total-gasto')).toContainText('200,00')
  await expect(gasAnalise.getByTestId('painel-indicador-necessidade')).toContainText('200,00')
  await page.screenshot({ path: process.env.PM_CAPTURAS ? `${process.env.PM_CAPTURAS}/gastos-analise.png` : undefined })

  await page.goto('/contas')
  const contas = page.locator('.painel-indicador')
  await expect(contas).toHaveCount(1)
  await expect(contas).not.toContainText('Saldo')
  await expect(contas.locator('.painel-indicador__linha', { hasText: 'Total à Ordem' })).toContainText('800,00')
  await expect(contas.locator('.painel-indicador__linha', { hasText: 'Poupança' })).toContainText('300,00')
  await expect(contas.getByTestId('painel-indicador-direita')).toHaveText(/Contas\s*2/)
  await page.screenshot({ path: process.env.PM_CAPTURAS ? `${process.env.PM_CAPTURAS}/contas.png` : undefined })
})
