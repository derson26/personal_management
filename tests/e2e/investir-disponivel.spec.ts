import { expect, test } from './ajudantes'

test('«Atualizar carteira de investimento» mostra a verde o líquido disponível para investir', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50003500001234567890123' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', valor: 500000, nome: 'Ordem' })
    const poupanca = await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Investimento',
      id_conta_mae: ordem.id_conta,
      valor: 100000,
      nome: 'Poupança Investimento',
    })
    await db.investir({ id_conta: poupanca.id_conta, valor: 30000, data: '2026-10-01' })
  })
  await page.goto('/contas')
  const conta = page.getByTestId('conta').filter({ hasText: 'Poupança Investimento' })
  await conta.getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByRole('button', { name: /Investir \/ Reforçar/ }).click()

  const disponivel = page.getByTestId('disponivel-investir')
  await expect(disponivel).toBeVisible()
  await expect(disponivel).toContainText('Valor líquido disponível para investir')
  await expect(disponivel).toContainText(/700,00/)
  await expect(disponivel).toHaveClass(/tom--positivo/)
})
