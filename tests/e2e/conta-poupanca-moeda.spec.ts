import { expect, test } from './ajudantes'

test('conta Poupança: só lista contas à Ordem da mesma moeda', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { tipo_de_conta: 'Ordem', valor: 0 }
    await db.criar('contas', { ...base, moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50', nome: 'Ordem EUR' })
    await db.criar('contas', {
      ...base,
      moeda: 'Dobra de São Tomé e Príncipe',
      sigla_da_moeda: 'STN',
      iban_id: 'ST01',
      nome: 'Ordem STN',
    })
  })

  await page.goto('/contas/inserir')
  await page.locator('#conta-tipo').selectOption('Poupança')
  const moeda = page.locator('#conta-moeda')
  const stn = await moeda.locator('option', { hasText: '(STN)' }).first().getAttribute('value')
  await moeda.selectOption(stn!)
  await expect(page.locator('#conta-mae option:not([disabled])')).toHaveText(['Ordem STN'])

  const eur = await moeda.locator('option', { hasText: '(EUR)' }).first().getAttribute('value')
  await moeda.selectOption(eur!)
  await expect(page.locator('#conta-mae option:not([disabled])')).toHaveText(['Ordem EUR'])

  // O servidor também recusa ligar uma Poupança em STN a uma conta à Ordem em EUR.
  const erro = await page.evaluate(async () => {
    const db = window.__db!
    const contas = await db.listar('contas')
    const ordemEur = contas.find((c) => c.nome === 'Ordem EUR')!
    try {
      await db.criar('contas', {
        moeda: 'Dobra de São Tomé e Príncipe',
        sigla_da_moeda: 'STN',
        tipo_de_conta: 'Poupança',
        subtipo_de_conta: 'Poupança Normal',
        id_conta_mae: ordemEur.id_conta,
        iban_id: 'ST02',
        valor: 0,
        nome: 'Poupança STN',
      })
      return 'aceite'
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(erro).toContain('mesma moeda')
})
