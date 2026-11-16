import { expect, test } from './ajudantes'

test('em Ver Gastos pode filtrar-se por subtipo', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      ...base,
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
    })
    const gasto = { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_gasto: 'Necessidade', valor: 1000 }
    await db.criar('gastos', { ...gasto, subtipo: 'Alimentação', descricao: 'Supermercado' })
    await db.criar('gastos', { ...gasto, subtipo: 'Habitação', descricao: 'Renda' })
  })

  await page.goto('/gastos')
  const lista = page.locator('.lista')
  await expect(lista.locator('.item')).toHaveCount(2)

  await page.selectOption('#filtro-subtipo', 'Alimentação')
  await expect(lista.locator('.item')).toHaveCount(1)
  await expect(lista).toContainText('Supermercado')
  await expect(lista).not.toContainText('Renda')

  await page.selectOption('#filtro-subtipo', 'Habitação')
  await expect(lista.locator('.item')).toHaveCount(1)
  await expect(lista).toContainText('Renda')

  await page.selectOption('#filtro-subtipo', '')
  await expect(lista.locator('.item')).toHaveCount(2)
})
