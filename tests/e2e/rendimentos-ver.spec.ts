import { expect, test } from './ajudantes'

test('cada rendimento mostra quem inseriu com a data e tem a opção Ver', async ({ page }) => {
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
      data: '2026-11-05',
    })
  })

  await page.goto('/rendimentos')
  const card = page.locator('.item', { hasText: 'Salário' })
  // «Inserido por: Nome · DD/MM/AAAA HH:MM»
  await expect(card.getByTestId('inserido-por')).toContainText('Inserido por')
  await expect(card.getByTestId('inserido-em')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/)
  await expect(card.getByTestId('inserido-hora')).toHaveText(/^\d{2}:\d{2}$/)

  // Ver, Editar e Apagar.
  await expect(card.locator('.acoes').getByRole('button', { name: 'Ver' })).toBeVisible()
  await expect(card.locator('.acoes').getByRole('link', { name: 'Editar' })).toBeVisible()
  await expect(card.locator('.acoes').getByRole('button', { name: 'Apagar' })).toBeVisible()

  await card.getByTestId('ver-rendimento').click()
  const detalhe = page.getByTestId('rendimento-detalhe')
  await expect(detalhe).toBeVisible()
  await expect(detalhe).toContainText('Salário')
  await expect(detalhe).toContainText('1000,00')
  await expect(detalhe).toContainText('Salário')
  await expect(detalhe).toContainText('Ordem')
  await expect(detalhe).toContainText('05/11/2026')
  // Repartição pelas percentagens do plano.
  await expect(detalhe).toContainText('500,00')
  await expect(detalhe).toContainText('300,00')
  await expect(detalhe).toContainText('200,00')
  await expect(detalhe).toContainText('Inserido por')
  await detalhe.getByRole('button', { name: 'Fechar' }).click()
  await expect(detalhe).toHaveCount(0)
})
