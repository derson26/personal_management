import { expect, test } from './ajudantes'

test('lembrete manual: ao passar a Pago pede a conta, regista o gasto e ficam ligados', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const plano = { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = { moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 0 }
    const ordem = await db.criar('contas', { ...conta, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco A' })
    await db.criar('contas', { ...conta, tipo_de_conta: 'Refeição', iban_id: 'R1', nome: 'Cartão Refeição' })
    await db.criar('planos', plano)
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      ...plano, id_conta: ordem.id_conta, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Ordenado', data: '2026-11-01',
    })
  })

  await page.goto('/gastos/lembretes')
  await page.getByTestId('lembretes-aba-inserir').click()
  await page.locator('#lembrete-data').fill('2099-01-19')
  await page.locator('#lembrete-valor').fill('56,99')
  await page.locator('#lembrete-descricao').fill('NOS')
  await page.getByTestId('guardar-lembrete').click()
  const estado = page.getByTestId('lembrete-estado')
  await expect(estado).toHaveText('Não Pago')

  // A conta só aparece com «Pago»; a de Refeição não serve para Habitação.
  await page.getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-descricao')).toHaveValue('NOS')
  await expect(page.locator('#lembrete-conta')).toHaveCount(0)
  await page.locator('#lembrete-estado').selectOption('Pago')
  await expect(page.locator('#lembrete-conta')).toBeVisible()
  await expect(page.locator('#lembrete-conta optgroup option')).toHaveCount(1)
  // Lembrete futuro pago antes: o débito é de hoje.
  const hoje = await page.locator('#lembrete-data-pagamento').getAttribute('max')
  await expect(page.locator('#lembrete-data-pagamento')).toHaveValue(hoje!)
  await page.locator('#lembrete-conta').selectOption({ index: 1 })
  await page.getByTestId('guardar-lembrete').click()
  await expect(page.getByTestId('operacao-resultado')).toHaveAttribute('data-resultado', 'sucesso')
  await expect(estado).toHaveText('Pago')

  // Ligado: o estado já não se muda no lembrete.
  await page.getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-estado')).toBeDisabled()
  await expect(page.getByTestId('lembrete-ligado')).toBeVisible()

  // O gasto está na página dos gastos, já nos lembretes, e a conta foi debitada.
  await page.goto('/gastos')
  const card = page.locator('.item', { hasText: 'NOS' })
  await expect(card).toContainText('56,99')
  await expect(card.getByTestId('adicionar-lembrete')).toBeDisabled()
  const saldo = await page.evaluate(async () => (await window.__db!.listar('contas')).find((c) => c.nome === 'Banco A')!.valor)
  expect(saldo).toBe(94301)

  // Apagar o gasto deixa o lembrete outra vez por pagar.
  await card.getByRole('button', { name: 'Apagar' }).click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(card).toHaveCount(0)
  await page.goto('/gastos/lembretes')
  await expect(estado).toHaveText('Não Pago')
})
