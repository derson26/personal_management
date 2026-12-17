import { expect, test } from './ajudantes'

test('numa conta Refeição o gasto só aceita o subtipo Alimentação', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const ids = await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    const refeicao = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Refeição', iban_id: 'REF1', nome: 'Cartão Refeição' })
    await db.criar('planos', { mes_ano: '12-2026', ...base })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '12-2026', id_conta: ordem.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Salário',
    })
    await db.criar('rendimentos', {
      mes_ano: '12-2026', id_conta: refeicao.id_conta, ...base, tipo_de_rendimento: 'Outros Rendimentos', valor: 20000, descricao: 'Subsídio',
    })
    return { ordem: Number(ordem.id_conta), refeicao: Number(refeicao.id_conta) }
  })

  await page.goto('/gastos/inserir')
  const subtipo = page.locator('#gasto-subtipo')
  await page.selectOption('#gasto-conta', String(ids.ordem))
  await page.selectOption('#gasto-subtipo', 'Transporte')

  // Conta Refeição: só «Alimentação», já escolhido, com a explicação.
  await page.selectOption('#gasto-conta', String(ids.refeicao))
  await expect(subtipo.locator('option')).toHaveCount(1)
  await expect(subtipo).toHaveValue('Alimentação')
  await expect(page.getByTestId('subtipo-refeicao')).toBeVisible()

  // Outra conta: todos os subtipos de novo.
  await page.selectOption('#gasto-conta', String(ids.ordem))
  await expect(subtipo.locator('option')).toHaveCount(9)
  await expect(page.getByTestId('subtipo-refeicao')).toHaveCount(0)

  // O servidor aplica a mesma regra.
  const erro = await page.evaluate(async (idRefeicao) => {
    try {
      await window.__db!.criar('gastos', {
        mes_ano: '12-2026', id_conta: idRefeicao, moeda: 'Euro', sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Necessidade', subtipo: 'Outros', valor: 500, descricao: 'Livro',
      })
      return ''
    } catch (e) {
      return (e as Error).message
    }
  }, ids.refeicao)
  expect(erro).toContain('Alimentação')
})
