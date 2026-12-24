import { expect, test } from './ajudantes'

test('transferência entre contas à Ordem de moedas diferentes pede a taxa de câmbio', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const ids = await page.evaluate(async () => {
    const db = window.__db!
    const eur = await db.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 100000, nome: 'Ordem EUR' })
    const stn = await db.criar('contas', { moeda: 'Dobra', sigla_da_moeda: 'STN', tipo_de_conta: 'Ordem', iban_id: 'ST01', valor: 0, nome: 'Ordem STN' })
    await db.criar('contas', { moeda: 'Dobra', sigla_da_moeda: 'STN', tipo_de_conta: 'Carteira', iban_id: 'IBAN_CARTEIRA', valor: 0, nome: 'Bolso STN' })
    return { eur: eur.id_conta, stn: stn.id_conta }
  })

  await page.goto(`/contas/movimentar?operacao=transferencia&origem=${ids.eur}`)
  const destino = page.locator('#trans-destino')
  // A carteira noutra moeda não é um destino permitido; a conta à Ordem em STN é.
  await expect(destino.locator('option', { hasText: 'Bolso STN' })).toBeDisabled()
  await expect(destino.locator('option', { hasText: 'Ordem STN' })).toBeEnabled()

  await destino.selectOption(String(ids.stn))
  await expect(page.getByTestId('trans-cambio')).toContainText('1 EUR = ? STN')
  await page.fill('#trans-valor', '100')
  await page.fill('#trans-cambio-valor', '24.5')
  await expect(page.getByTestId('trans-cambio-resumo')).toContainText('2450,00')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-resultado')).toContainText('Transferência registada')

  const saldos = await page.evaluate(async (ids) => {
    const contas = await window.__db!.listar('contas')
    const v = (id: number) => contas.find((c: { id_conta: number }) => c.id_conta === id)!.valor
    return { eur: v(ids.eur), stn: v(ids.stn) }
  }, ids)
  expect(saldos).toEqual({ eur: 90000, stn: 245000 })
})
