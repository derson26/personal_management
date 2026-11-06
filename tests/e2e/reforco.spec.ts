import { expect, test } from './ajudantes'

test('os reforços do plano somam-se e não podem ser reduzidos', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idPerc = await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const perc = await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    return perc.id_percentagem_plano
  })

  const reforcoNecessidade = async () =>
    page.evaluate(async () => (await window.__db!.listar('percentagens-plano'))[0]!.reforco_necessidade)

  // 1.º reforço: +50 €.
  await page.goto('/planos/reforcar')
  await page.fill('#reforco-necessidade', '50')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('50,00')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)
  expect(await reforcoNecessidade()).toBe(5000)

  // 2.º reforço: +20 € soma-se ao anterior (70 €), não o substitui.
  await page.goto('/planos/reforcar')
  await expect(page.locator('#reforco-necessidade')).toHaveValue('0')
  await page.fill('#reforco-necessidade', '20')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('70,00')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)
  expect(await reforcoNecessidade()).toBe(7000)

  // O servidor recusa reduzir um reforço já feito.
  const mensagem = await page.evaluate(async (id) => {
    try {
      await window.__db!.atualizar('percentagens-plano', id, { reforco_necessidade: 1000 })
      return 'sem erro'
    } catch (e) {
      return (e as Error).message
    }
  }, idPerc)
  expect(mensagem).toBe('O reforço só pode aumentar: não é possível reduzir um reforço já feito.')
  expect(await reforcoNecessidade()).toBe(7000)
})
