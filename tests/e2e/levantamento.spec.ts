import { expect, test } from './ajudantes'

test('levantamento numa conta à Ordem debita o valor e a taxa', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 10000, nome: 'Banco' })
    await db.criar('contas', { ...base, tipo_de_conta: 'Investimento', iban_id: 'PT51', valor: 10000, nome: 'Corretora' })
  })

  await page.goto('/contas')
  await expect(page.getByTestId('conta')).toHaveCount(2)

  // Só a conta à Ordem tem a opção no menu Ações.
  const corretora = page.getByTestId('conta').filter({ hasText: 'Corretora' })
  await corretora.getByRole('button', { name: /Ações/ }).click()
  await expect(corretora.getByTestId('levantar')).toHaveCount(0)

  const banco = page.getByTestId('conta').filter({ hasText: 'Banco' })
  await banco.getByRole('button', { name: /Ações/ }).click()
  await banco.getByTestId('levantar').click()

  const form = page.getByTestId('form-levantamento')
  await expect(form).toBeVisible()
  await expect(page.getByTestId('levantamento-disponivel')).toContainText('100,00')

  // Acima do disponível: o botão fica bloqueado.
  await form.getByLabel('Valor a levantar').fill('99')
  await form.getByLabel('Taxa do levantamento').fill('2')
  await expect(form.getByRole('button', { name: 'Registar levantamento' })).toBeDisabled()

  await form.getByLabel('Valor a levantar').fill('50')
  await form.getByLabel('Taxa do levantamento').fill('1.5')
  await expect(page.getByTestId('levantamento-resumo')).toContainText('51,50')
  await form.getByRole('button', { name: 'Registar levantamento' }).click()
  await expect(page.getByText('Levantamento registado.')).toBeVisible()
  await expect(page.getByTestId('levantamento-disponivel')).toContainText('48,50')

  const movimentos = await page.evaluate(() => window.__db!.listar('movimentos'))
  expect(movimentos.map((m) => [m.tipo_operacao, m.valor]).sort()).toEqual([
    ['Comissão', -150],
    ['Levantamento', -5000],
  ])
})
