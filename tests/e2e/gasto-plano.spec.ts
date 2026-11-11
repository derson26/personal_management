import { expect, test } from './ajudantes'

test('um gasto só passa com plano ativo e valor disponível; sem valor, pede reforço', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  const idPerc = await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const perc = await db.criar('percentagens-plano', {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    return perc.id_percentagem_plano
  })

  // Plano a zero: o formulário avisa, aponta para o reforço e não deixa gravar.
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Lazer')
  await page.fill('#gasto-valor', '10')
  await expect(page.getByTestId('excede-plano')).toBeVisible()
  await expect(page.getByTestId('excede-plano').locator('a')).toHaveAttribute('href', '/planos/reforcar')
  await expect(page.locator('button[type="submit"]')).toBeDisabled()

  // O servidor aplica a mesma regra.
  const mensagem = await page.evaluate(async () => {
    const conta = (await window.__db!.listar('contas'))[0]!
    try {
      await window.__db!.criar('gastos', {
        mes_ano: '10-2026',
        id_conta: conta.id_conta,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Lazer',
        subtipo: 'Outros',
        valor: 1000,
        descricao: 'Cinema',
      })
      return 'sem erro'
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(mensagem).toBe('O gasto excede o valor disponível no plano. Faz um reforço do plano.')

  // Depois do reforço (20 € em Lazer), o gasto de 10 € passa.
  await page.evaluate(
    async (id) => window.__db!.atualizar('percentagens-plano', id, { reforco_lazer: 2000 }),
    idPerc,
  )
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Lazer')
  await page.fill('#gasto-valor', '10')
  await expect(page.getByTestId('disponivel-plano')).toContainText('20,00')
  await expect(page.getByTestId('excede-plano')).toHaveCount(0)
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/gastos$/)
  const total = await page.evaluate(async () => (await window.__db!.listar('gastos')).length)
  expect(total).toBe(1)
})
