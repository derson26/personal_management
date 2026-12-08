import { expect, test } from './ajudantes'

test('painel › Analisar › Contas: o painel da Análise de Contas, com o total das contas da moeda', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const eur = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...eur, valor: 100000, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('contas', {
      ...eur,
      valor: 50000,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      nome: 'Poupança',
    })
    // Corretora: saldo líquido 200 € + carteira 300 €.
    await db.criar('contas', { ...eur, valor: 20000, valor_atual: 30000, tipo_de_conta: 'Investimento', iban_id: 'PT52', nome: 'Corretora' })
    // Outra moeda: não entra no total.
    await db.criar('contas', { moeda: 'Dobra', sigla_da_moeda: 'STN', valor: 999900, tipo_de_conta: 'Ordem', iban_id: 'ST01', nome: 'Ordem STN' })
    await db.criar('planos', { mes_ano: '11-2026', ...eur })
  })

  await page.goto('/')
  await page.selectOption('#p-plano', '11-2026|EUR')
  await page.selectOption('#p-modo', 'Contas')
  // 1000 + 500 + 200 + 300 = 2000 €.
  const painel = page.getByTestId('analise-contas')
  await expect(painel.getByTestId('analise-total-geral')).toContainText('2000,00')
  await expect(painel.getByTestId('painel-indicador-total-geral')).toBeVisible()
  // Sem seletor de moeda próprio (o Painel já o tem) e com Descarregar PDF / Imprimir.
  await expect(painel.locator('.seletor-moeda')).toHaveCount(0)
  await expect(painel.getByTestId('pdf-imprimir')).toBeVisible()
})
