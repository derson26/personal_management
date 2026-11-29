import { expect, test } from './ajudantes'

test('transferir ações: a ação inteira muda de conta e uma parte divide-se', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', valor: 0 }
    const corretora = await db.criar('contas', { ...base, iban_id: 'PT01', nome: 'Corretora A' })
    await db.criar('contas', { ...base, iban_id: 'PT02', nome: 'Corretora B' })
    for (const [nome, quantidade] of [
      ['Apple', 10],
      ['Microsoft', 4],
    ] as const) {
      await db.criar('posicoes-investimento', {
        id_conta: corretora.id_conta,
        tipo: 'Ação',
        ticker: nome,
        nome,
        industria: 'Tecnologia',
        quantidade,
      })
    }
  })

  await page.goto('/contas')
  const origem = page.locator('li.item', { hasText: 'Corretora A' }).first()
  await origem.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('transferir-acoes').click()
  await expect(page).toHaveURL(/\/contas\/transferir-acoes/)

  // Destino escolhido por omissão: a outra corretora.
  await expect(page.locator('#acoes-destino option:checked')).toHaveText(/Corretora B/)
  await expect(page.getByTestId('acao-transferir')).toHaveCount(2)
  const apple = page.getByTestId('acao-transferir').filter({ hasText: 'Apple' })
  const microsoft = page.getByTestId('acao-transferir').filter({ hasText: 'Microsoft' })
  await apple.locator('input[type="checkbox"]').check()
  await microsoft.locator('input[type="checkbox"]').check()
  await microsoft.locator('input[inputmode="decimal"]').fill('1,5')
  await page.getByRole('button', { name: 'Transferir ações' }).click()
  await expect(page).toHaveURL(/\/contas$/)

  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const db = window.__db!
        const contas = await db.listar('contas')
        const nome = new Map(contas.map((c) => [c.id_conta, c.nome]))
        return (await db.listar('posicoes-investimento'))
          .map((p) => `${nome.get(p.id_conta)}|${p.nome}|${p.quantidade}`)
          .sort()
      }),
    )
    .toEqual(['Corretora A|Microsoft|2.5', 'Corretora B|Apple|10', 'Corretora B|Microsoft|1.5'])
})
