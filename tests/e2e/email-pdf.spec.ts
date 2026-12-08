import { expect, test, textoDoPdf } from './ajudantes'

test('desafio: PDF (na ordem do ecrã) e «Enviar por email» para a própria conta', async ({ page, conta }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const eur = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...eur, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('contas', {
      ...eur,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      valor: 100000,
      nome: 'Poupança',
    })
    await db.criar('planos', { mes_ano: '11-2026', ...eur })
  })

  await page.goto('/desafios')
  await page.fill('#desafio-pct-EUR', '10')
  await page.fill('#desafio-data-EUR', '2026-10-30')
  await page.fill('#simular-anos-EUR', '2')
  await page.getByRole('button', { name: 'Criar simulação' }).click()
  await expect(page.getByTestId('desafio-falta')).toContainText('100,00')

  const pdf = await textoDoPdf(page, page.getByTestId('pdf-descarregar'))
  for (const texto of ['Desafios financeiros · Euro (EUR)', 'VALOR INICIAL', 'Por alcançar', 'Juros do ano', 'Falta para os juros', 'Anos e juros', 'Ano 1 - 30 Out 2027', '1100,00 EUR', 'Contas do desafio', 'Poupança']) {
    expect(pdf, texto).toContain(texto)
  }
  // As contas vêm depois dos anos (último lugar, como no ecrã).
  expect(pdf.indexOf('Contas do desafio')).toBeGreaterThan(pdf.indexOf('Anos e juros'))

  await page.getByTestId('pdf-email').click()
  await expect(page.getByTestId('pdf-email-estado')).toHaveText(`PDF enviado para ${conta}.`)
})

test('contas: o resumo por categoria também envia o PDF por email', async ({ page, conta }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await window.__db!.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem', valor: 5000 })
  })
  await page.goto('/contas')
  const resumo = page.locator('section.cartao', { hasText: 'Resumo por categoria' })
  await resumo.getByTestId('pdf-email').click()
  await expect(resumo.getByTestId('pdf-email-estado')).toContainText(conta)
})
