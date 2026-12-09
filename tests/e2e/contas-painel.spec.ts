import { expect, test } from './ajudantes'

test('/contas em painel: cabeçalho, indicadores, resumo por categoria e contas por tipo', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco Principal', valor: 150000 })
    const inv = await db.criar('contas', { ...base, tipo_de_conta: 'Investimento', iban_id: 'BR1', nome: 'Corretora', valor: 20000 })
    await db.atualizar('contas', inv.id_conta, { valor_investido: 10000, valor_atual: 15000 })
  })
  await page.goto('/contas')
  const painel = page.getByTestId('contas-painel')
  await expect(painel.getByTestId('painel-cabecalho')).toContainText('Contas bancárias')
  // O título só aparece no cabeçalho do painel (não repetido por cima).
  await expect(page.getByRole('heading', { name: 'Contas bancárias' })).toHaveCount(1)
  await expect(painel.getByTestId('painel-cabecalho-direita')).toHaveText('2 conta(s)')
  await expect(painel.getByTestId('painel-indicador-total-geral')).toBeVisible()
  await expect(painel.getByTestId('contas-total-geral')).toHaveText(/1850,00/)
  await expect(painel.getByTestId('contas-grupo-Ordem').getByTestId('conta')).toHaveCount(1)
  const corretora = painel.getByTestId('contas-grupo-Investimento').getByTestId('conta')
  await expect(corretora.getByTestId('painel-conta-carteira')).toContainText('50,00')
  // As ações continuam no cartão da conta.
  await corretora.getByRole('button', { name: /Ações/ }).click()
  await expect(page.getByTestId('menu-acoes-conta')).toBeVisible()
})
