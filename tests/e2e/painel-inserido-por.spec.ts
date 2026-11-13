import { expect, test } from './ajudantes'

test('o painel mostra quem inseriu os gastos e os rendimentos', async ({ page }) => {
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
    await db.criar('gastos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      ...base,
      tipo_de_gasto: 'Lazer',
      subtipo: 'Outros',
      valor: 500,
      descricao: 'Café',
    })
  })

  await page.goto('/')
  await page.selectOption('#p-plano', '11-2026|EUR')
  await page.selectOption('#p-modo', 'Gastos')
  const autorGasto = page.locator('.item', { hasText: 'Café' }).getByTestId('inserido-por')
  await expect(autorGasto).toContainText('Inserido por')
  await expect(autorGasto.locator('strong')).not.toBeEmpty()

  await page.selectOption('#p-modo', 'Rendimento')
  const autorRendimento = page.locator('.item', { hasText: 'Salário' }).getByTestId('inserido-por')
  await expect(autorRendimento).toContainText('Inserido por')
})
