import { expect, test } from './ajudantes'

test('o painel lista os planos ativos de todas as moedas', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    for (const [moeda, sigla] of [['Euro', 'EUR'], ['Dólar', 'USD']] as const) {
      await db.criar('contas', { moeda, sigla_da_moeda: sigla, valor: 0, tipo_de_conta: 'Ordem', iban_id: `PT-${sigla}`, nome: `Ordem ${sigla}` })
      await db.criar('planos', { mes_ano: '11-2026', moeda, sigla_da_moeda: sigla })
    }
  })

  await page.goto('/')
  const ativos = page.locator('#p-plano optgroup').first()
  await expect(ativos.locator('option')).toHaveCount(2)
  await expect(ativos).toContainText('EUR')
  await expect(ativos).toContainText('USD')

  // Escolher o plano de outra moeda muda a moeda ativa.
  await page.selectOption('#p-plano', '11-2026|USD')
  await expect(page.getByTestId('seletor-moeda').getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true')
  await page.selectOption('#p-plano', '11-2026|EUR')
  await expect(page.getByTestId('seletor-moeda').getByRole('button', { name: 'EUR' })).toHaveAttribute('aria-pressed', 'true')

  // Mudar a moeda no seletor passa para o plano ativo dessa moeda.
  await page.getByTestId('seletor-moeda').getByRole('button', { name: 'USD' }).click()
  await expect(page.locator('#p-plano')).toHaveValue('11-2026|USD')
})
