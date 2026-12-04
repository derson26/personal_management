import { expect, test } from './ajudantes'

test('contas e planos com movimentos não se apagam; o extrato mostra a hora', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const comMovimentos = await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT01', valor: 0, nome: 'Com movimentos',
    })
    await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT02', valor: 0, nome: 'Vazia',
    })
    await db.criar('movimentos', {
      id_conta: comMovimentos.id_conta, tipo_operacao: 'Depósito', data: '2026-12-01', valor: 10000, descricao: 'Depósito',
    })
    await db.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
  })

  // Extrato: hora:minutos:segundos.
  await page.goto('/contas')
  const conta = page.locator('li.item', { hasText: 'Com movimentos' }).first()
  await conta.getByRole('button', { name: 'Extrato' }).click()
  await expect(page.getByTestId('movimento-hora').first()).toHaveText(/^\d{2}:\d{2}:\d{2}$/)

  // Conta com movimentos: Apagar desativado, com a explicação.
  await conta.getByRole('button', { name: /Ações/ }).first().click()
  const menu = page.getByTestId('menu-acoes-conta')
  await expect(menu.getByTestId('apagar-conta')).toBeDisabled()
  await expect(menu.getByTestId('apagar-conta-bloqueado')).toContainText('não pode ser apagada')
  await page.keyboard.press('Escape')

  // O servidor também recusa.
  const erro = await page.evaluate(async () => {
    const contas = await window.__db!.listar('contas')
    const id = contas.find((c) => c.nome === 'Com movimentos')!.id_conta
    try {
      await window.__db!.remover('contas', id)
      return ''
    } catch (e) {
      return String((e as Error).message)
    }
  })
  expect(erro).toContain('não pode ser apagada')

  // Conta sem movimentos: pode ser apagada.
  await page.locator('li.item', { hasText: 'Vazia' }).first().getByRole('button', { name: /Ações/ }).first().click()
  await expect(page.getByTestId('menu-acoes-conta').getByTestId('apagar-conta')).toBeEnabled()
  await page.keyboard.press('Escape')

  // Plano sem movimentos: pode ser apagado; com rendimento, não.
  await page.goto('/planos')
  await expect(page.getByTestId('apagar-plano')).toBeEnabled()
  await page.evaluate(async () => {
    const contas = await window.__db!.listar('contas')
    const id = contas.find((c) => c.nome === 'Vazia')!.id_conta
    await window.__db!.criar('rendimentos', {
      mes_ano: '12-2026', id_conta: id, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_rendimento: 'Salario', valor: 50000,
      descricao: 'Salário',
    })
  })
  await page.reload()
  await expect(page.getByTestId('apagar-plano')).toBeDisabled()
  await expect(page.getByTestId('apagar-plano-bloqueado')).toContainText('não pode ser apagado')
})
