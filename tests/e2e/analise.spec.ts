import { expect, test, textoDoPdf } from './ajudantes'

test('páginas de análise renderizam', async ({ page }) => {
  const alvos = [
    { url: '/planos/analise', titulo: 'Plano por mês' },
    { url: '/contas/analise', titulo: 'Análise de Contas' },
    { url: '/gastos/analise', titulo: 'Gastos por plano' },
    { url: '/rendimentos/analise', titulo: 'Análise de Rendimentos' },
  ]

  for (const alvo of alvos) {
    await page.goto(alvo.url)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('h2', { hasText: alvo.titulo })).toBeVisible({ timeout: 15_000 })
  }
})

test('análise de contas: PDF em painel (Descarregar PDF e Imprimir)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50 0001', nome: 'Banco Principal', valor: 150000 })
    await db.criar('contas', { ...base, tipo_de_conta: 'Investimento', iban_id: 'IB1', nome: 'Corretora', valor: 10000, valor_investido: 20000, valor_atual: 25000 })
  })
  await page.goto('/contas/analise')
  // O ecrã tem o mesmo desenho do PDF: indicadores, resumo por categoria e cartões das contas.
  await expect(page.getByTestId('painel-cabecalho')).toContainText('Análise de Contas')
  // Um só cartão: Total geral com o n.º de contas à direita do título e o Total
  // à Ordem e o Investimento (cada um com a %) por baixo.
  await expect(page.locator('.painel-indicador')).toHaveCount(1)
  const total = page.getByTestId('painel-indicador-total-geral')
  await expect(total.getByTestId('painel-indicador-valor')).toContainText('1850,00')
  await expect(total).not.toContainText('Saldo')
  await expect(total.locator('.painel-indicador__linha', { hasText: 'Total à Ordem' })).toContainText('1500,00')
  await expect(total.locator('.painel-indicador__linha', { hasText: 'Investimento' })).toContainText('350,00') // 100 + 250 de carteira
  await expect(total.locator('.painel-indicador__linha', { hasText: 'Investimento' })).toContainText('(18,9%)')
  await expect(total.getByTestId('painel-indicador-direita')).toHaveText(/Contas\s*2/)
  await expect(total.locator('.painel-indicador__linha', { hasText: 'Contas' })).toHaveCount(0)
  await expect(page.getByTestId('analise-total-geral')).toContainText('1850,00')
  await expect(page.getByTestId('painel-conta')).toHaveCount(2)
  await expect(page.getByTestId('painel-conta-carteira')).toContainText('+50,00')
  await expect(page.getByTestId('pdf-imprimir')).toBeEnabled()
  await page.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Análise de Contas', 'Total geral', '1850,00 EUR', 'Resumo por categoria', 'Banco Principal', 'Corretora', 'Carteira de Investimento', '+50,00 EUR', 'TOTAL GERAL', 'Total à Ordem', 'Investimento 350,00 EUR (18,9%)', 'Contas 2']) {
    expect(pdf, texto).toContain(texto)
  }
})

test('análise de rendimentos e de gastos mostra também os cards de cada registo', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const mes = new Date().toISOString().slice(0, 7).split('-').reverse().join('-')
  await page.evaluate(async (mes_ano) => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'LU56 0030', nome: 'BGL', valor: 0 })
    await db.criar('planos', { mes_ano, ...base })
    await db.criar('percentagens-plano', {
      mes_ano, sigla_da_moeda: 'EUR', percentagem_necessidade: 65, percentagem_lazer: 5, percentagem_poupanca: 30,
    })
    await db.criar('rendimentos', {
      mes_ano, id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salarie Autocars Meyers',
    })
    await db.criar('gastos', {
      mes_ano, id_conta: conta.id_conta, ...base, tipo_de_gasto: 'Necessidade', subtipo: 'Alimentação', valor: 4520, descricao: 'Supermercado',
    })
  }, mes)

  await page.goto('/rendimentos/analise')
  await expect(page.getByTestId('painel-indicador-total-rendimento')).toBeVisible()
  const rendimento = page.locator('li.item', { hasText: 'Salarie Autocars Meyers' })
  await expect(rendimento).toBeVisible()
  await expect(rendimento).toContainText('2000,00')
  await expect(rendimento.getByTestId('rendimento-banco')).toContainText('BGL')
  await expect(rendimento.getByTestId('inserido-por')).toBeVisible()
  // Só os cards: sem o cabeçalho da lista (total, Inserir, PDF) nem os filtros.
  await expect(page.getByTestId('rendimentos-total')).toHaveCount(0)
  await expect(page.locator('#filtro-rend-mes')).toHaveCount(0)
  // Só o PDF do painel (a lista não tem o seu).
  await expect(page.getByTestId('pdf-descarregar')).toHaveCount(1)
  // O PDF da análise leva tudo: a tabela por plano e cada rendimento.
  // O PDF está no menu «⋯» do cabeçalho.
  await expect(page.getByTestId('pdf-descarregar')).toBeHidden()
  await page.getByTestId('pdf-menu').click()
  const pdfRend = await textoDoPdf(page, page.getByRole('button', { name: 'Descarregar PDF' }))
  expect(pdfRend).toContain('Registados')
  expect(pdfRend).toContain('Salarie Autocars Meyers')
  await rendimento.getByTestId('ver-rendimento').click()
  await expect(page.getByTestId('rendimento-detalhe')).toBeVisible()

  await page.goto('/gastos/analise')
  await expect(page.locator('h2', { hasText: 'Gastos por plano' })).toBeVisible()
  const gasto = page.locator('li.item', { hasText: 'Supermercado' })
  await expect(gasto).toBeVisible()
  await expect(gasto).toContainText('45,20')
  await expect(gasto.getByTestId('inserido-por')).toBeVisible()
  await expect(page.getByTestId('gastos-total')).toHaveCount(0)
  await expect(page.locator('#filtro-mes')).toHaveCount(0)
  await page.getByTestId('pdf-menu').click()
  const pdfGastos = await textoDoPdf(page, page.getByRole('button', { name: 'Descarregar PDF' }))
  expect(pdfGastos).toContain('Supermercado')
  expect(pdfGastos).toContain('Alimenta')
})

test('análise de gastos: painel com select do plano (ecrã e PDF)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    for (const mes of ['10-2026', '11-2026']) {
      await db.criar('planos', { mes_ano: mes, ...base })
      await db.criar('percentagens-plano', { mes_ano: mes, sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
    }
    // Só o plano mais recente fica Ativo: os gastos de outubro entram enquanto é o único.
    await db.criar('rendimentos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salário' })
    await db.criar('gastos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_gasto: 'Necessidade', subtipo: 'Alimentação', valor: 5000, descricao: 'Mercado Novembro' })
    await db.criar('gastos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_gasto: 'Lazer', subtipo: 'Transporte', valor: 3000, descricao: 'Cinema Novembro' })
  })
  await page.goto('/gastos/analise')
  await expect(page.getByTestId('painel-cabecalho')).toContainText('Análise de Gastos')
  await expect(page.locator('#analise-plano')).toHaveValue('')
  await expect(page.getByTestId('painel-indicador-total-gasto')).toContainText('80,00')
  await expect(page.getByTestId('gastos-por-tipo')).toContainText('Necessidades')
  await expect(page.getByTestId('gastos-por-subtipo')).toContainText('Alimentação')

  // Um só plano: indicadores com orçado e disponível; a lista e o PDF só desse plano.
  await page.selectOption('#analise-plano', '11-2026')
  await expect(page.getByTestId('painel-indicador-necessidade')).toContainText('Disponível')
  await expect(page.getByTestId('painel-indicador-necessidade')).toContainText('950,00')
  await expect(page.getByTestId('analise-gastos-lista').locator('li.item')).toHaveCount(2)
  // Arrumação: barra de filtros, barra das categorias e subtítulo sem o plano; as
  // tabelas por tipo e subtipo continuam.
  await expect(page.getByTestId('gastos-filtros-analise')).toBeVisible()
  await expect(page.getByTestId('gastos-barra')).toBeVisible()
  await expect(page.getByTestId('gastos-por-subtipo')).toBeVisible()
  await expect(page.getByTestId('painel-cabecalho')).not.toContainText('Novembro')
  await page.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Análise de Gastos', 'Novembro', 'TOTAL GASTO', '80,00 EUR', 'Mercado Novembro', 'Total por tipo', 'Total por subtipo']) {
    expect(pdf, texto).toContain(texto)
  }

  // Outro plano sem gastos: mensagem e PDF desativado.
  await page.selectOption('#analise-plano', '10-2026')
  await expect(page.getByText('Ainda não há gastos para analisar.')).toBeVisible()
  await expect(page.getByTestId('pdf-descarregar')).toBeDisabled()
})

test('análise de rendimentos: painel com select do plano (ecrã e PDF)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    for (const mes of ['10-2026', '11-2026']) {
      await db.criar('planos', { mes_ano: mes, ...base })
      await db.criar('percentagens-plano', { mes_ano: mes, sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
    }
    await db.criar('rendimentos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salário Novembro' })
    await db.criar('rendimentos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer', valor: 10000, descricao: 'Prémio' })
  })
  await page.goto('/rendimentos/analise')
  await expect(page.getByTestId('painel-cabecalho')).toContainText('Análise de Rendimentos')
  await expect(page.locator('#analise-plano')).toHaveValue('')
  await expect(page.getByTestId('painel-indicador-total-rendimento')).toContainText('2100,00')
  // Repartição: 50% do salário em Necessidades; o «Por Categoria» vai inteiro para o Lazer.
  await expect(page.getByTestId('painel-indicador-necessidade')).toContainText('1000,00')
  await expect(page.getByTestId('painel-indicador-lazer')).toContainText('700,00')
  await expect(page.getByTestId('rendimentos-por-conta')).toContainText('Banco')
  // Os cartões já mostram a repartição: sem «Rendimento por plano», «Repartição por
  // categoria» nem «Total por tipo».
  for (const id of ['rendimentos-por-plano', 'rendimentos-reparticao', 'rendimentos-por-tipo']) {
    await expect(page.getByTestId(id), id).toHaveCount(0)
  }
  // Sem plano escolhido não há percentagem no cabeçalho dos cartões.
  await expect(page.getByTestId('painel-indicador-selo')).toHaveCount(0)

  await page.selectOption('#analise-plano', '11-2026')
  await expect(page.getByTestId('analise-rendimentos-lista').locator('li.item')).toHaveCount(2)
  // Com um plano: a percentagem do plano à direita do título de cada categoria.
  await expect(page.getByTestId('painel-indicador-necessidade').getByTestId('painel-indicador-selo')).toHaveText('Plano Novembro 50%')
  // A verde (--ok), para dar destaque.
  await expect(page.getByTestId('painel-indicador-necessidade').getByTestId('painel-indicador-selo')).toHaveCSS('color', 'rgb(34, 197, 94)')
  await expect(page.getByTestId('painel-indicador-lazer').getByTestId('painel-indicador-selo')).toHaveText('Plano Novembro 30%')
  await expect(page.getByTestId('painel-indicador-poupanca').getByTestId('painel-indicador-selo')).toHaveText('Plano Novembro 20%')
  await expect(page.getByTestId('painel-indicador-total-rendimento').getByTestId('painel-indicador-selo')).toHaveCount(0)
  // Arrumação: sem transferido, a linha «Transferido» a 0 não aparece no ecrã (o PDF
  // mantém-na); a barra da repartição continua.
  await expect(page.getByTestId('painel-indicador-total-rendimento')).not.toContainText('Transferido')
  await expect(page.getByTestId('rendimentos-barra')).toBeVisible()
  await page.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Análise de Rendimentos', 'Novembro', 'TOTAL DE RENDIMENTO', '2100,00 EUR', 'Salário Novembro', 'Total por conta', 'Plano Novembro 50%', 'Plano Novembro 30%', 'Plano Novembro 20%', 'Composição por categoria', '50% de 2000,00 EUR', 'Salário Novembro', '100% de 100,00 EUR', 'Prémio', 'Total Lazer']) {
    expect(pdf, texto).toContain(texto)
  }
  // O PDF também não repete a repartição dos cartões.
  for (const texto of ['Rendimento por plano', 'Repartição por categoria', 'Total por tipo']) {
    expect(pdf, texto).not.toContain(texto)
  }

  await page.selectOption('#analise-plano', '10-2026')
  await expect(page.getByText('Ainda não há rendimentos para analisar.')).toBeVisible()
  await expect(page.getByTestId('pdf-descarregar')).toBeDisabled()
})

test('rendimentos: o painel conta o transferido do plano anterior (Rendimentos e Análise)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    await db.criar('planos', { mes_ano: '10-2026', ...base })
    await db.criar('percentagens-plano', { mes_ano: '10-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
    // 200 € em outubro sem gastos: sobram 100 € + 60 € = 160 € para novembro.
    await db.criar('rendimentos', { mes_ano: '10-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 20000, descricao: 'Salário Outubro' })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', { mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
    await db.criar('rendimentos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Por Categoria', categoria: 'Necessidade', valor: 4500, descricao: 'Renda recebida' })
  })

  for (const url of ['/rendimentos', '/rendimentos/analise']) {
    await page.goto(url)
    await page.selectOption('#analise-plano', '11-2026')
    // 45 € registados + 160 € transferidos.
    const total = page.getByTestId('painel-indicador-total-rendimento')
    await expect(total, url).toContainText('205,00')
    await expect(total, url).toContainText('160,00')
    // N.º de rendimentos: 1 registado + o transferido do plano anterior; sem «Maior rendimento».
    await expect(total.locator('.painel-indicador__linha', { hasText: 'N.º de rendimentos' }), url).toContainText('2')
    await expect(total, url).not.toContainText('Maior rendimento')
    await expect(page.getByTestId('painel-cabecalho'), url).toContainText('2 rendimento')
    // Necessidades: 45 € (Por Categoria) + 80 € (50% do transferido).
    await expect(page.getByTestId('painel-indicador-necessidade'), url).toContainText('125,00')
    // Composição por baixo do valor: o transferido (50% de 160 €) e o «Por Categoria» (100%).
    const partesNec = page.getByTestId('painel-indicador-necessidade').getByTestId('composicao-parte')
    await expect(partesNec, url).toHaveCount(2)
    await expect(partesNec.nth(0), url).toContainText('50% de 160,00')
    await expect(partesNec.nth(0), url).toContainText('(Plano anterior)')
    await expect(partesNec.nth(0).getByTestId('composicao-valor'), url).toContainText('80,00')
    await expect(partesNec.nth(1), url).toContainText('100% de 45,00')
    await expect(partesNec.nth(1), url).toContainText('(Renda recebida)')
    const partesLazer = page.getByTestId('painel-indicador-lazer').getByTestId('composicao-parte')
    await expect(partesLazer, url).toHaveCount(1)
    await expect(partesLazer.nth(0), url).toContainText('30% de 160,00')
    // Poupança: 20% do transferido (sem reforço).
    const partesPoup = page.getByTestId('painel-indicador-poupanca').getByTestId('composicao-parte')
    await expect(partesPoup, url).toHaveCount(1)
    await expect(partesPoup.nth(0), url).toContainText('20% de 160,00')
    await expect(partesPoup.nth(0).getByTestId('composicao-valor'), url).toContainText('32,00')
    // Sem as tabelas que repetiam os cartões; há a barra da repartição.
    await expect(page.getByTestId('rendimentos-por-plano'), url).toHaveCount(0)
    await expect(page.getByTestId('rendimentos-reparticao'), url).toHaveCount(0)
    await expect(page.getByTestId('rendimentos-por-tipo'), url).toHaveCount(0)
    await expect(page.getByTestId('rendimentos-barra'), url).toBeVisible()
    // A lista mostra o transferido e os rendimentos do plano.
    await expect(page.getByTestId('rendimento-transferido'), url).toHaveCount(1)
    await expect(page.locator('li.item', { hasText: 'Renda recebida' }), url).toBeVisible()
    await expect(page.locator('li.item', { hasText: 'Salário Outubro' }), url).toHaveCount(0)
  }
  // Na página Rendimentos o total (com o transferido) está no painel; a lista só
  // mostra o seu total com um filtro de conta ou tipo («Total filtrado»).
  await page.goto('/rendimentos')
  await page.selectOption('#analise-plano', '')
  await expect(page.getByTestId('painel-indicador-total-rendimento')).toContainText('405,00')
  await expect(page.getByTestId('rendimentos-por-plano')).toHaveCount(0)
  await expect(page.getByTestId('rendimentos-total')).toHaveCount(0)
  await page.selectOption('#analise-plano', '11-2026')
  await expect(page.getByTestId('painel-cabecalho')).not.toContainText('Novembro')
  await page.selectOption('#filtro-rend-tipo', 'Por Categoria')
  await expect(page.getByTestId('rendimentos-total')).toContainText('Total filtrado')
  await expect(page.getByTestId('rendimentos-total')).toContainText('45,00')
  await expect(page.getByTestId('rendimento-transferido')).toHaveCount(0)
  await page.selectOption('#filtro-rend-tipo', '')
  // PDF, Imprimir e Email no menu «⋯».
  await expect(page.getByTestId('pdf-descarregar')).toBeHidden()
  await page.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Transferido', '160,00 EUR', '205,00 EUR', 'Rendimento transferido do plano anterior', 'Renda recebida']) {
    expect(pdf, texto).toContain(texto)
  }
  // O PDF também não repete a repartição dos cartões.
  for (const texto of ['Rendimento por plano', 'Repartição por categoria', 'Total por tipo']) {
    expect(pdf, texto).not.toContain(texto)
  }
})
