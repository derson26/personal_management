import { expect, test } from './ajudantes'

test('poupança: pelo menu, mostra o valor atual, o líquido e as contas, sem desafio criado', async ({ page }) => {
  await page.goto('/poupanca')
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('poupanca-vazia')).toBeVisible()
  await page.evaluate(async () => {
    const db = window.__db!
    const euro = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...euro, tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 70000, nome: 'Banco' })
    await db.criar('contas', {
      ...euro, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', id_conta_mae: ordem.id_conta,
      iban_id: 'PT51', valor: 100000, nome: 'Poupança A',
    })
    await db.criar('contas', { ...euro, tipo_de_conta: 'Investimento', iban_id: 'PT52', valor: 50000, valor_atual: 30000, nome: 'Corretora' })
  })

  await page.goto('/')
  await page.locator('.topo__botao').click()
  const menu = page.locator('#menu-principal')
  await menu.getByTestId('menu-ver-inserir').click()
  await menu.locator('a.menu__ver[href="/poupanca"]').click()
  await expect(page).toHaveURL(/\/poupanca$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Poupança')

  // A conta à Ordem não entra; o líquido é o disponível (sem a carteira).
  await expect(page.getByTestId('desafio-valor-atual')).toContainText('1800,00')
  await expect(page.getByTestId('desafio-liquido')).toContainText('1500,00')
  const contas = page.getByTestId('desafio-conta')
  await expect(contas).toHaveCount(2)
  await expect(contas.filter({ hasText: 'Poupança A' })).toContainText('Valor disponível: 1000,00')
  await expect(contas.filter({ hasText: 'Corretora' })).toContainText('Carteira de Investimento: 300,00')
  // Só para ver: sem formulário.
  await expect(page.locator('main form, main input')).toHaveCount(0)
  if (process.env.PM_FOTO) await page.screenshot({ path: `${process.env.PM_FOTO}-${page.viewportSize()!.width}.png` })
})
