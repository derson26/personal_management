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

  // Por cima da lista: o painel dos gastos (o mesmo desenho da Análise), com o
  // select do plano partilhado com a Análise de Gastos.
  const painel = page.getByTestId('painel-gastos')
  await expect(painel).toContainText('Resumo dos Gastos')
  await expect(painel.getByTestId('painel-indicador-total-gasto')).toContainText('20,00')
  await expect(painel.getByRole('link', { name: 'Análise' })).toBeVisible()
  await expect(painel.getByRole('link', { name: 'Inserir gasto' })).toBeVisible()
  await expect(page.locator('#filtro-mes')).toHaveCount(0)
  await page.selectOption('#analise-plano', '11-2026')
  await expect(page.getByTestId('gastos-por-plano')).toContainText('Novembro')
  await painel.getByRole('link', { name: 'Análise' }).click()
  await expect(page).toHaveURL(/\/gastos\/analise$/)
  await expect(page.locator('#analise-plano')).toHaveValue('11-2026')
})
