import { expect, test } from './ajudantes'

// Depois de «Guardar alterações» numa conta (ou num movimento do extrato), a
// página `/contas` volta a mostrar essa conta, em vez de ficar no topo.

async function criarContas(page: import('@playwright/test').Page): Promise<number> {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50003500001234567890123', tipo_de_conta: 'Ordem' }
    for (let i = 0; i < 8; i++) {
      await db.criar('contas', { ...base, valor: 1000, nome: `Extra ${i}` })
    }
    const ultima = await db.criar('contas', { ...base, valor: 5000, nome: 'Conta no fundo' })
    return ultima.id_conta as number
  })
}

async function contaVisivel(page: import('@playwright/test').Page, nome: string) {
  const conta = page.getByTestId('conta').filter({ hasText: nome })
  await expect(conta).toBeInViewport()
  await page.waitForTimeout(300)
  await expect(conta).toBeInViewport()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
}

test('editar uma conta volta a /contas nessa conta, não no topo', async ({ page }) => {
  await criarContas(page)
  await page.goto('/contas')
  const conta = page.getByTestId('conta').filter({ hasText: 'Conta no fundo' })
  await conta.scrollIntoViewIfNeeded()
  await conta.getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByRole('link', { name: 'Editar' }).click()
  await expect(page).toHaveURL(/\/contas\/inserir\?id=/)

  await page.getByRole('button', { name: 'Guardar alterações' }).click()

  await expect(page).toHaveURL(/\/contas$/)
  await contaVisivel(page, 'Conta no fundo')
})

test('editar um movimento volta a /contas nessa conta, com o extrato aberto', async ({ page }) => {
  const idConta = await criarContas(page)
  const idMov = await page.evaluate(async (id) => {
    const mov = await window.__db!.criar('movimentos', {
      id_conta: id,
      tipo_operacao: 'Depósito',
      data: new Date().toISOString().slice(0, 10),
      descricao: 'Depósito teste',
      valor: 1000,
    })
    return mov.id_movimento as number
  }, idConta)

  await page.goto(`/contas/movimento-inserir?id=${idMov}`)
  await page.getByRole('button', { name: 'Guardar alterações' }).click()

  await expect(page).toHaveURL(/\/contas$/)
  await contaVisivel(page, 'Conta no fundo')
  await expect(page.getByTestId('conta').filter({ hasText: 'Conta no fundo' }).locator('.extrato')).toBeVisible()
})
