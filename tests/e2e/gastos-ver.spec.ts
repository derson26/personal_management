import { expect, test } from './ajudantes'

test('cada gasto mostra quem inseriu com a data e tem a opção Ver', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      ...base,
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
    })
    await db.criar('gastos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      ...base,
      tipo_de_gasto: 'Lazer',
      subtipo: 'Outros',
      valor: 500,
      descricao: 'Café',
      data: '2026-11-10',
    })
  })

  await page.goto('/gastos')
  const card = page.locator('.item', { hasText: 'Café' })
  // «Inserido por: Nome · DD/MM/AAAA HH:MM»
  await expect(card.getByTestId('inserido-por')).toContainText('Inserido por')
  await expect(card.getByTestId('inserido-em')).toHaveText(/\d{2}\/\d{2}\/\d{4}$/)
  await expect(card.getByTestId('inserido-hora')).toHaveText(/^\d{2}:\d{2}$/)

  // Ver, Editar e Apagar.
  await expect(card.locator('.acoes').getByRole('button', { name: 'Ver' })).toBeVisible()
  await expect(card.locator('.acoes').getByRole('link', { name: 'Editar' })).toBeVisible()
  await expect(card.locator('.acoes').getByRole('button', { name: 'Apagar' })).toBeVisible()

  await card.getByTestId('ver-gasto').click()
  const detalhe = page.getByTestId('gasto-detalhe')
  await expect(detalhe).toBeVisible()
  await expect(detalhe).toContainText('Café')
  await expect(detalhe).toContainText('5,00')
  await expect(detalhe).toContainText('Lazer')
  await expect(detalhe).toContainText('Ordem')
  await expect(detalhe).toContainText('10/11/2026')
  await expect(detalhe).toContainText('Inserido por')
  await detalhe.getByRole('button', { name: 'Fechar' }).click()
  await expect(detalhe).toHaveCount(0)
})
