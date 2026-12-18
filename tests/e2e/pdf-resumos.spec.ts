import { expect, test, textoDoPdf } from './ajudantes'

const NOME_LONGO = 'CBC - Horizon KBC Dynamic Responsible Investing Fund'

test('PDF das contas: resumo por categoria e nomes completos (painel e /contas)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async (nome) => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'BE80 7320 0000 0000', nome: 'KBC Ordem', valor: 750000 })
    await db.criar('contas', { ...base, tipo_de_conta: 'Refeição', iban_id: 'R1', nome: 'Cartão refeição', valor: 1240 })
    await db.criar('contas', {
      ...base, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Investimento', id_conta_mae: ordem.id_conta, iban_id: 'BE80 7320 0000 0000', nome, valor: 0,
    })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', { mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
  }, NOME_LONGO)

  // /contas › Resumo por categoria: Descarregar PDF e Imprimir.
  await page.goto('/contas')
  const resumo = page.getByTestId('painel-cabecalho')
  await expect(resumo.getByTestId('pdf-imprimir')).toBeEnabled()
  await resumo.getByTestId('pdf-menu').click()
  const pdfContas = await textoDoPdf(page, resumo.getByTestId('pdf-descarregar'))
  for (const texto of ['Resumo por categoria', 'Ordem', 'Refeição', 'Total geral', '7512,40 EUR', 'CBC - Horizon KBC', 'Investing Fund']) {
    expect(pdfContas).toContain(texto)
  }
  expect(pdfContas).not.toContain('…')

  // Painel › Analisar › Contas: o mesmo PDF.
  await page.goto('/')
  await page.selectOption('#p-plano', '11-2026|EUR')
  await page.selectOption('#p-modo', 'Contas')
  const pdfPainel = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  expect(pdfPainel).toContain('Resumo por categoria')
  expect(pdfPainel).toContain('Total geral')
  expect(pdfPainel).toContain('Investing Fund')
  expect(pdfPainel).not.toContain('…')
})

test('PDF dos gastos: totais por tipo e por subtipo', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', { mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20 })
    await db.criar('rendimentos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salário' })
    const gasto = (tipo_de_gasto: string, subtipo: string, valor: number, descricao: string) =>
      db.criar('gastos', { mes_ano: '11-2026', id_conta: conta.id_conta, ...base, tipo_de_gasto, subtipo, valor, descricao })
    await gasto('Necessidade', 'Alimentação', 5000, 'Supermercado')
    await gasto('Necessidade', 'Alimentação', 2500, 'Talho')
    await gasto('Necessidade', 'Habitação', 40000, 'Renda')
    await gasto('Lazer', 'Transporte', 3000, 'Táxi')
  })

  for (const url of ['/gastos/analise', '/']) {
    await page.goto(url)
    // Na Análise de Gastos o PDF está no menu «⋯».
    if (url === '/gastos/analise') await page.getByTestId('pdf-menu').click()
    let botao = page.getByRole('button', { name: 'Descarregar PDF' })
    if (url === '/') {
      await page.selectOption('#p-plano', '11-2026|EUR')
      await page.selectOption('#p-modo', 'Gastos')
      botao = page.getByTestId('pdf-descarregar')
    }
    const pdf = await textoDoPdf(page, botao)
    for (const texto of ['Total por tipo', 'Total por subtipo', 'Necessidade', '475,00 EUR', 'Lazer', '30,00 EUR', 'Alimentação', '75,00 EUR', 'Habitação', '400,00 EUR', '505,00 EUR']) {
      expect(pdf, `${url}: ${texto}`).toContain(texto)
    }
  }
})
