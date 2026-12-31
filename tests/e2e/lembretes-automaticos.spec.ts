import { expect, test } from './ajudantes'
import type { Page } from '@playwright/test'

async function preparar(page: Page) {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const plano = { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await db.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('planos', plano)
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
  })
}

/** Exclui o único lembrete da secção. */
async function excluirLembrete(page: Page, seccao: string) {
  await page.goto(`/${seccao}/lembretes`)
  await page.getByTestId('excluir-lembrete').click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByTestId('lembretes-vazio')).toBeVisible()
}

test('adicionar aos lembretes: ao inserir (Sim/Não) e pelo botão do card', async ({ page }) => {
  await preparar(page)

  // Rendimento com «Sim»: o lembrete fica criado e o botão do card desativado.
  await page.goto('/rendimentos/inserir')
  await expect(page.locator('#rend-lembrete')).toHaveValue('false')
  await page.locator('#rend-valor').fill('1000')
  await page.locator('#rend-descricao').fill('Ordenado')
  await page.locator('#rend-data').fill('2026-11-20')
  await page.locator('#rend-lembrete').selectOption({ label: 'Sim' })
  await page.getByRole('button', { name: 'Registar rendimento' }).click()
  await expect(page).toHaveURL(/\/rendimentos$/)
  const botaoRendimento = page.locator('.item', { hasText: 'Ordenado' }).getByTestId('adicionar-lembrete')
  await expect(botaoRendimento).toBeDisabled()

  await page.goto('/rendimentos/lembretes')
  await expect(page.getByTestId('lembrete')).toContainText('Ordenado')
  await expect(page.getByTestId('lembrete-data')).toHaveText('20/11/2026')
  await expect(page.getByTestId('lembrete-estado')).toHaveText('Recebido')

  // Excluir o lembrete volta a ativar o botão, que o cria de novo.
  await excluirLembrete(page, 'rendimentos')
  await page.goto('/rendimentos')
  await expect(botaoRendimento).toBeEnabled()
  await botaoRendimento.click()
  await expect(page.getByTestId('operacao-resultado')).toHaveAttribute('data-resultado', 'sucesso')
  await expect(botaoRendimento).toBeDisabled()

  // Gasto com «Não» (por omissão): o botão do card fica ativo.
  await page.goto('/gastos/inserir')
  await page.locator('#gasto-valor').fill('50')
  await page.locator('#gasto-descricao').fill('Internet')
  await page.getByRole('button', { name: 'Registar gasto' }).click()
  await expect(page).toHaveURL(/\/gastos$/)
  const botaoGasto = page.locator('.item', { hasText: 'Internet' }).getByTestId('adicionar-lembrete')
  await expect(botaoGasto).toBeEnabled()
  await botaoGasto.click()
  await expect(botaoGasto).toBeDisabled()
  await excluirLembrete(page, 'gastos')
  await page.goto('/gastos')
  await expect(botaoGasto).toBeEnabled()

  // Gasto com «Sim»; ao editar, o campo não aparece.
  await page.goto('/gastos/inserir')
  await page.locator('#gasto-valor').fill('20')
  await page.locator('#gasto-descricao').fill('Ginásio')
  await page.locator('#gasto-lembrete').selectOption({ label: 'Sim' })
  await page.getByRole('button', { name: 'Registar gasto' }).click()
  await expect(page).toHaveURL(/\/gastos$/)
  const card = page.locator('.item', { hasText: 'Ginásio' })
  await expect(card.getByTestId('adicionar-lembrete')).toBeDisabled()
  await card.getByRole('link', { name: 'Editar' }).click()
  await expect(page.locator('#gasto-descricao')).toHaveValue('Ginásio')
  await expect(page.locator('#gasto-lembrete')).toHaveCount(0)
})
