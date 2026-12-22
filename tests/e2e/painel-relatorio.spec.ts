import { expect, test, textoDoPdf } from './ajudantes'

test('painel › Analisar › Relatório: primeira opção, gráficos do plano, contas e desafio, e o PDF', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const eur = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...eur, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco' })
    await db.criar('contas', {
      ...eur,
      valor: 100000,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      nome: 'Poupança',
    })
    await db.criar('planos', { mes_ano: '12-2026', ...eur })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', { mes_ano: '12-2026', id_conta: ordem.id_conta, ...eur, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salário' })
    await db.criar('gastos', { mes_ano: '12-2026', id_conta: ordem.id_conta, ...eur, tipo_de_gasto: 'Necessidade', subtipo: 'Alimentação', valor: 40000, descricao: 'Mercado' })
    await db.criar('gastos', { mes_ano: '12-2026', id_conta: ordem.id_conta, ...eur, tipo_de_gasto: 'Lazer', subtipo: 'Transporte', valor: 10000, descricao: 'Cinema' })
    await db.criar('desafios', {
      ...eur,
      percentagem: 10,
      data_inicio: '2026-01-01',
      data_fim: '2029-01-01',
      valor_base: 100000,
      duracao: 36,
      valor_retorno: 10000,
      total_vencimento: 110000,
    })
  })

  await page.goto('/')
  // «Relatório» é a primeira opção do «Analisar».
  await expect(page.locator('#p-modo option:not([disabled])').first()).toHaveAttribute('value', 'Relatorio')
  await page.selectOption('#p-plano', '12-2026|EUR')
  await page.selectOption('#p-modo', 'Relatorio')

  const relatorio = page.getByTestId('relatorio-financeiro')
  await expect(relatorio.getByTestId('painel-cabecalho')).toContainText('Relatório financeiro')
  // Entradas 2000 €, gastos 500 € (25%), saldo 1500 €.
  await expect(relatorio.getByTestId('relatorio-resumo')).toContainText('25%')
  await expect(relatorio.getByTestId('painel-indicador-entradas')).toContainText('2000,00')
  await expect(relatorio.getByTestId('painel-indicador-entradas')).toContainText('Total de rendimento')
  await expect(relatorio.getByTestId('painel-indicador-gastos')).toContainText('500,00')
  await expect(relatorio.getByTestId('painel-indicador-saldo')).toContainText('1500,00')
  // Gráficos: barras do orçamento por categoria e circulares dos gastos e das contas.
  await expect(relatorio.getByTestId('relatorio-barras-orcamento-Necessidade')).toContainText('1000,00')
  await expect(relatorio.getByTestId('relatorio-disponivel-Necessidade')).toContainText('600,00')
  await expect(relatorio.getByTestId('relatorio-circular-gastos-Lazer')).toContainText('100,00')
  await expect(relatorio.getByTestId('relatorio-circular-contas-Poupança')).toContainText('1000,00')
  // Desafio: valor atual 1000 € (a poupança), objetivo final 1331 €.
  await expect(relatorio.getByTestId('relatorio-desafio')).toContainText('1331,00')
  await expect(relatorio.getByTestId('relatorio-desafio-ano')).toContainText('Faltam')

  const texto = await textoDoPdf(page, relatorio.getByTestId('pdf-descarregar'))
  expect(texto).toContain('Relatório financeiro')
  expect(texto).toContain('Orçamento por categoria')
  expect(texto).toContain('Gastos por categoria')
  expect(texto).toContain('Contas por tipo')
  expect(texto).toContain('Desafio financeiro')
  await expect(relatorio.getByTestId('pdf-imprimir')).toBeVisible()
})
