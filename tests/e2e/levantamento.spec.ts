import { expect, test } from './ajudantes'

test('levantamento da conta à Ordem para a carteira física / bolso', async ({ page }) => {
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
  await expect(page.getByTestId('menu-acoes-conta').getByTestId('levantar')).toHaveCount(0)
  await page.keyboard.press('Escape')

  const banco = page.getByTestId('conta').filter({ hasText: 'Banco' })
  await banco.getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByTestId('levantar').click()

  // Sem carteira física / bolso não é possível levantar.
  const form = page.getByTestId('form-levantamento')
  await expect(page.getByTestId('levantamento-sem-carteira')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Registar levantamento' })).toBeDisabled()

  // Cria a carteira pelo atalho do aviso (a carteira não tem IBAN/ID).
  await page.getByTestId('levantamento-sem-carteira').getByRole('link').click()
  await expect(page.locator('#conta-tipo')).toHaveValue('Carteira')
  await expect(page.locator('#conta-iban')).toHaveCount(0)
  await page.locator('#conta-nome').fill('Bolso')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByTestId('conta').filter({ hasText: 'Bolso' })).toBeVisible()

  await page.goto('/contas/movimentar?operacao=levantamento')
  await expect(form).toBeVisible()
  await expect(form.locator('#lev-carteira')).toContainText('Bolso')
  await expect(page.getByTestId('levantamento-disponivel')).toContainText('100,00')

  // Acima do disponível: o botão fica bloqueado.
  await form.getByLabel('Valor a levantar').fill('99')
  await form.getByLabel('Taxa do levantamento').fill('2')
  await expect(form.getByRole('button', { name: 'Registar levantamento' })).toBeDisabled()

  await form.getByLabel('Valor a levantar').fill('50')
  await form.getByLabel('Taxa do levantamento').fill('1.5')
  await expect(page.getByTestId('levantamento-resumo')).toContainText('51,50')
  await form.getByRole('button', { name: 'Registar levantamento' }).click()
  await expect(page.getByTestId('operacao-resultado')).toContainText('Levantamento registado.')
  await expect(page.getByTestId('levantamento-disponivel')).toContainText('48,50')

  const contas = await page.evaluate(() => window.__db!.listar('contas'))
  const saldo = (nome: string) => contas.find((c) => c.nome === nome)?.valor
  expect(saldo('Banco')).toBe(4850)
  expect(saldo('Bolso')).toBe(5000)

  // A carteira tem as ações da conta à Ordem, exceto o levantamento.
  await page.goto('/contas')
  const bolso = page.getByTestId('conta').filter({ hasText: 'Bolso' })
  await expect(page.getByRole('heading', { name: 'Carteira Física / Bolso' })).toBeVisible()
  await expect(bolso.locator('small').first()).toHaveText('Euro')
  await bolso.getByRole('button', { name: /Ações/ }).click()
  await expect(page.getByTestId('menu-acoes-conta').getByRole('link', { name: 'Depositar' })).toBeVisible()
  await expect(page.getByTestId('menu-acoes-conta').getByRole('link', { name: /Transferir/ })).toBeVisible()
  await expect(page.getByTestId('menu-acoes-conta').getByTestId('levantar')).toHaveCount(0)
})
