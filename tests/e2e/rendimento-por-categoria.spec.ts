import { expect, test } from './ajudantes'

test('rendimento «Por Categoria»: escolhe a categoria e reforça só essa categoria do plano', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 0,
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
  })

  await page.goto('/rendimentos/inserir')
  await expect(page.locator('#rend-tipo option')).toHaveText(['Salário', 'Por Categoria', 'Outros Rendimentos'])
  // O campo da categoria só aparece no tipo «Por Categoria».
  await expect(page.locator('#rend-categoria')).toHaveCount(0)
  await page.selectOption('#rend-tipo', 'Por Categoria')
  await expect(page.locator('#rend-categoria')).toBeVisible()
  await expect(page.locator('#rend-categoria option:not([disabled])')).toHaveText(['Necessidades', 'Lazer', 'Poupança'])
  await page.selectOption('#rend-categoria', 'Lazer')
  await page.fill('#rend-valor', '150')
  await page.fill('#rend-descricao', 'Prémio')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/rendimentos$/)

  const r = await page.evaluate(async () => {
    const db = window.__db!
    return { rend: (await db.listar('rendimentos'))[0]!, conta: (await db.listar('contas'))[0]! }
  })
  expect(r.rend.tipo_de_rendimento).toBe('Por Categoria')
  expect(r.rend.categoria).toBe('Lazer')
  expect(r.conta.valor).toBe(15000)
  await expect(page.locator('.item').filter({ hasText: 'Prémio' })).toContainText('Por Categoria · Lazer')

  // O Lazer do plano recebe os 150 € como reforço (não é repartido).
  await page.goto('/planos')
  await expect(page.locator('.pct').filter({ hasText: 'Lazer' }).first()).toContainText('150,00')
  await expect(page.getByTestId('plano-categoria-Lazer').getByTestId('categoria-reforco')).toContainText('150,00')
})
