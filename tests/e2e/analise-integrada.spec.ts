import { expect, test, textoDoPdf } from './ajudantes'

test('análise integrada: total por moeda e conversão com taxas guardadas', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 100000 })
    await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'IB1', nome: 'Corretora',
      valor: 10000, valor_atual: 15000,
    })
    await db.criar('contas', { moeda: 'Dobra', sigla_da_moeda: 'STN', tipo_de_conta: 'Ordem', iban_id: 'ST1', nome: 'BISTP', valor: 2450000 })
  })

  await page.goto('/contas')
  await page.getByTestId('abrir-integrada').click()
  await expect(page).toHaveURL(/\/contas\/integrada$/)
  // Total em cada moeda (EUR: 1000 + 100 + 150 de carteira).
  await expect(page.getByTestId('integrada-moeda-EUR')).toContainText('1250,00')
  await expect(page.getByTestId('integrada-moeda-STN')).toContainText('24')

  // Converter para Libra: 1 GBP = 1,25 EUR e 1 GBP = 30,625 STN.
  await page.selectOption('#integrada-destino', 'GBP')
  await expect(page.getByTestId('integrada-falta-taxa')).toContainText('EUR, STN')
  // Pares «GBP ⇄ moeda»: o lado da Libra começa em 1.
  await expect(page.locator('#taxa-EUR-GBP')).toHaveValue('1')
  await page.fill('#taxa-EUR', '1,25') // com vírgula (teclado do iPhone)
  // 100 GBP ⇄ 3062,5 STN dá a mesma taxa que 1 GBP ⇄ 30,625 STN (e com ponto).
  await page.fill('#taxa-STN-GBP', '100')
  await page.fill('#taxa-STN', '3062.5')
  await expect(page.getByTestId('par-STN')).toContainText('1 GBP = 30,625 STN')
  // As setas trocam os lados (a taxa não muda).
  const par = page.getByTestId('par-EUR')
  await expect(par.locator('input').first()).toHaveAttribute('id', 'taxa-EUR-GBP')
  await page.getByTestId('trocar-EUR').click()
  await expect(par.locator('input').first()).toHaveAttribute('id', 'taxa-EUR')
  await expect(par).toContainText('1 GBP = 1,25 EUR')
  const tabela = page.getByTestId('integrada-tabela')
  await expect(tabela.locator('tbody tr').nth(0)).toContainText('1000,00') // 1250 / 1,25
  await expect(tabela.locator('tbody tr').nth(1)).toContainText('800,00') // 24 500 / 30,625
  await expect(page.getByTestId('integrada-total')).toContainText('1800,00')
  await expect(page.getByTestId('integrada-falta-taxa')).toHaveCount(0)
  // O convertido aparece a verde por baixo do total de cada moeda.
  await expect(page.getByTestId('integrada-convertido-EUR')).toContainText('1000,00')
  await expect(page.getByTestId('integrada-convertido-STN')).toContainText('800,00')

  // O ecrã tem o mesmo desenho do PDF: património total e as contas de cada moeda.
  await expect(page.getByTestId('integrada-patrimonio')).toContainText('Património total (GBP)')
  await expect(page.getByTestId('painel-grupo-EUR').getByTestId('painel-conta')).toHaveCount(2)
  await expect(page.getByTestId('painel-grupo-STN')).toContainText('BISTP')

  // PDF (descarregar e imprimir).
  await expect(page.getByTestId('pdf-imprimir')).toBeEnabled()
  // Os botões do PDF estão no menu «⋯».
  await page.getByTestId('pdf-menu').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pdf-descarregar').click()])
  expect(download.suggestedFilename()).toMatch(/analise-integrada-.*\.pdf/)
  // Painel: património total, um cartão por moeda, a conversão e as contas de cada moeda.
  await page.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Património total (GBP)', '1800,00 GBP', 'Total por moeda', '1 GBP = 1,25 EUR', 'Corretora', 'BISTP', 'Valor Atual da Carteira', 'Página 1 de']) {
    expect(pdf, texto).toContain(texto)
  }

  // Guardar: as taxas ficam na BD e voltam ao reabrir (a moeda escolhida também).
  await page.getByTestId('integrada-guardar').click()
  await expect(page.locator('.aviso--ok')).toContainText('Taxas de câmbio guardadas.')
  const taxas = await page.evaluate(async () => (await window.__db!.listar('taxas-cambio')).length)
  expect(taxas).toBe(2)
  await page.reload()
  await expect(page.locator('#integrada-destino')).toHaveValue('GBP')
  await expect(page.locator('#taxa-EUR')).toHaveValue('1,25')
  await expect(page.getByTestId('integrada-total')).toContainText('1800,00')

  // Converter para uma moeda das contas: essa não precisa de taxa.
  await page.selectOption('#integrada-destino', 'EUR')
  await expect(page.locator('#taxa-EUR')).toHaveCount(0)
  await expect(page.getByTestId('integrada-total')).toContainText('1250,00')
  await expect(page.getByTestId('integrada-falta-taxa')).toContainText('STN')
  // Na própria moeda de destino não há convertido; sem taxa também não.
  await expect(page.getByTestId('integrada-convertido-EUR')).toHaveCount(0)
  await expect(page.getByTestId('integrada-convertido-STN')).toHaveCount(0)
})
