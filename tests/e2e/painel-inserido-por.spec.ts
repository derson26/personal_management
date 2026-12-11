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

  // O painel da Análise de Gastos (do plano escolhido, sem select próprio) e, por
  // baixo, a lista de /gastos com os filtros de conta, tipo e subtipo.
  await expect(page.getByTestId('analise-gastos')).toBeVisible()
  await expect(page.getByTestId('analise-gastos').locator('#analise-plano')).toHaveCount(0)
  await expect(page.getByTestId('gastos-por-plano')).toContainText('Novembro')
  await expect(page.locator('#filtro-mes')).toHaveCount(0)
  await expect(page.locator('#filtro-subtipo')).toBeVisible()
  await expect(page.getByTestId('gastos-total')).toContainText('5,00')
  // Filtrar por tipo: Necessidade esconde o café (Lazer).
  await page.selectOption('#filtro-tipo', 'Necessidade')
  await expect(page.locator('.item', { hasText: 'Café' })).toHaveCount(0)

  await page.selectOption('#p-modo', 'Rendimento')
  await expect(page.getByTestId('analise-rendimentos')).toBeVisible()
  // Sem as tabelas que repetiam os cartões (por plano, repartição e por tipo).
  await expect(page.getByTestId('rendimentos-por-plano')).toHaveCount(0)
  await expect(page.getByTestId('rendimentos-reparticao')).toHaveCount(0)
  await expect(page.getByTestId('rendimentos-por-tipo')).toHaveCount(0)
  await expect(page.getByTestId('rendimentos-por-conta')).toContainText('Ordem')
  // Composição por baixo do valor das categorias (50% / 30% / 20% de 1000 €).
  await expect(page.getByTestId('painel-indicador-necessidade').getByTestId('composicao-parte')).toContainText('50% de 1000,00')
  await expect(page.getByTestId('painel-indicador-lazer').getByTestId('composicao-parte')).toContainText('30% de 1000,00')
  await expect(page.getByTestId('painel-indicador-poupanca').getByTestId('composicao-parte')).toContainText('20% de 1000,00')
  await expect(page.getByTestId('painel-indicador-poupanca').getByTestId('composicao-valor')).toContainText('200,00')
  // No Painel a lista mantém os seus filtros de conta e tipo e o total.
  await expect(page.locator('#filtro-rend-conta')).toBeVisible()
  await expect(page.locator('#filtro-rend-tipo')).toBeVisible()
  await expect(page.getByTestId('rendimentos-total')).toBeVisible()
  const autorRendimento = page.locator('.item', { hasText: 'Salário' }).getByTestId('inserido-por')
  await expect(autorRendimento).toContainText('Inserido por')
  // Como em /rendimentos: repartição pelas percentagens e banco onde foi creditado.
  await expect(page.locator('.item', { hasText: 'Salário' }).locator('.subdivisao')).toContainText('500,00')
  await expect(page.getByTestId('rendimento-banco')).toContainText('Ordem')
})

test('o painel gera o PDF de cada modo de análise', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem ↪ 🙂' })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026', id_conta: conta.id_conta, ...base,
      tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Salário com uma descrição muito comprida para caber',
    })
    await db.criar('gastos', {
      mes_ano: '11-2026', id_conta: conta.id_conta, ...base,
      tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 500, descricao: 'Café',
    })
  })

  await page.goto('/')
  await page.selectOption('#p-plano', '11-2026|EUR')
  for (const [modo, ficheiro] of [
    ['Rendimento', /analise-rendimentos-.*\.pdf/],
    ['Gastos', /analise-gastos-.*\.pdf/],
    ['Contas', /analise-contas-.*\.pdf/],
    ['Plano', /analise-plano-.*\.pdf/],
  ] as const) {
    await page.selectOption('#p-modo', modo)
    await expect(page.getByTestId('pdf-imprimir')).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pdf-descarregar').click()])
    expect(download.suggestedFilename()).toMatch(ficheiro)
  }
})
