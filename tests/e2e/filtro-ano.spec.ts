import { expect, test } from './ajudantes'

test('o campo Ano filtra os planos, os gastos, os rendimentos e o Painel', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    // Só o plano Ativo aceita registos: cada plano é preenchido antes de criar o seguinte.
    for (const [mes_ano, salario, gasto] of [
      ['11-2025', 100000, 1000],
      ['12-2025', 200000, 2000],
      ['01-2026', 300000, 4000],
    ] as const) {
      await db.criar('planos', { mes_ano, ...base })
      await db.criar('percentagens-plano', {
        mes_ano, sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
      })
      const registo = { mes_ano, id_conta: conta.id_conta, ...base }
      await db.criar('rendimentos', { ...registo, tipo_de_rendimento: 'Salario', valor: salario, descricao: `Salário ${mes_ano}` })
      await db.criar('gastos', { ...registo, tipo_de_gasto: 'Necessidade', subtipo: 'Habitação', valor: gasto, descricao: `Renda ${mes_ano}` })
    }
  })
  const semScrollHorizontal = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // Gastos: o ano filtra a lista, os totais e as opções do plano.
  await page.goto('/gastos')
  const itens = page.locator('.painel-lista .item')
  await expect(itens).toHaveCount(3)
  await expect(page.locator('#analise-ano option')).toHaveText(['Todos', '2026', '2025'])
  await expect(page.locator('#analise-plano optgroup').first()).toContainText('Janeiro 2026')
  await page.selectOption('#analise-ano', '2025')
  await expect(itens).toHaveCount(2)
  await expect(page.getByTestId('painel-indicador-total-gasto')).toContainText('30,00')
  await expect(page.getByTestId('gastos-por-plano').locator('tbody tr')).toHaveCount(2)
  await expect(page.locator('#analise-plano option')).toHaveText(['Todos', 'Dezembro', 'Novembro'])
  await page.selectOption('#analise-plano', '12-2025')
  await expect(itens).toHaveCount(1)
  await semScrollHorizontal()
  // A Análise de Gastos segue o mesmo ano e plano.
  await page.getByTestId('painel-gastos').getByRole('link', { name: 'Análise' }).click()
  await expect(page.locator('#analise-ano')).toHaveValue('2025')
  await expect(page.locator('#analise-plano')).toHaveValue('12-2025')
  // Um plano de outro ano volta a «Todos os planos».
  await page.selectOption('#analise-ano', '2026')
  await expect(page.locator('#analise-plano')).toHaveValue('')
  await expect(page.getByTestId('analise-gastos-total')).toContainText('40,00')
  await semScrollHorizontal()

  // Rendimentos: 2025 = 1000 + 2000 + o que Dezembro recebeu de Novembro (800 − 10).
  await page.goto('/rendimentos')
  await page.selectOption('#analise-ano', '2025')
  await expect(page.getByTestId('painel-indicador-total-rendimento')).toContainText('3790,00')
  await expect(page.getByTestId('rendimento-transferido')).toHaveCount(1)
  await expect(page.locator('.painel-lista')).not.toContainText('Salário 01-2026')
  // A sobra de Dezembro conta no plano de Janeiro, mesmo só com 2026 à vista.
  await page.selectOption('#analise-ano', '2026')
  await expect(page.getByTestId('rendimento-transferido')).toHaveCount(1)
  await expect(page.getByTestId('rendimento-transferido')).toContainText('Janeiro 2026')
  await semScrollHorizontal()

  // Plano: a lista e a Análise mostram só os planos do ano.
  await page.goto('/planos')
  await expect(page.getByTestId('plano')).toHaveCount(3)
  await page.selectOption('#planos-ano', '2025')
  await expect(page.getByTestId('plano')).toHaveCount(2)
  await page.getByTestId('plano').first().getByRole('button', { name: 'Análise' }).click()
  await expect(page.locator('#planos-ano')).toHaveValue('2025')
  await expect(page.getByTestId('analise-plano')).toHaveCount(2)

  // Painel: o select do plano só tem os do ano; mudar de ano muda de plano.
  await page.goto('/')
  await page.selectOption('#p-ano', '2026')
  await expect(page.locator('#p-plano option:not([disabled])')).toHaveCount(1)
  await page.selectOption('#p-plano', '01-2026|EUR')
  await page.selectOption('#p-ano', '2025')
  await expect(page.locator('#p-plano')).toHaveValue('12-2025|EUR')
  await semScrollHorizontal()
  await page.selectOption('#p-ano', '')
  await expect(page.locator('#p-plano')).toHaveValue('12-2025|EUR')
})
