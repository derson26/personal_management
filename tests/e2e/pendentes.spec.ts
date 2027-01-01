import type { Page } from '@playwright/test'
import { expect, test } from './ajudantes'

async function preparar(page: Page) {
  await page.evaluate(async () => {
    const db = window.__db!
    const conta = (nome: string, valor: number) =>
      db.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor, nome })
    await conta('Banco A', 100000)
    await conta('Banco B', 0)
    await db.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30,
      percentagem_poupanca: 20, reforco_necessidade: 50000,
    })
  })
}

const saldos = (page: Page) =>
  page.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.valor))

/** Atrasa as escritas, para o spinner se ver. */
async function atrasar(page: Page) {
  await page.route('**/api/espacos/*/operacao', async (rota) => {
    await new Promise((r) => setTimeout(r, 600))
    await rota.continue()
  })
}

async function abrirMenu(page: Page) {
  await page.locator('.topo__botao').click()
  await page.getByTestId('menu-ver-inserir').click()
}

async function confirmarDialogo(page: Page) {
  await page.getByRole('dialog').getByRole('button').last().click()
}

test('gasto pendente: menu com badge, efetuar debita a conta e apagar mostra o spinner', async ({ page }) => {
  await preparar(page)
  await abrirMenu(page)
  await expect(page.getByTestId('menu-lembrete')).toBeVisible()
  await expect(page.getByTestId('menu-pendente-gastos')).toHaveCount(0)
  await expect(page.getByTestId('menu-pendente-contas')).toHaveCount(0)

  await page.goto('/gastos/inserir')
  await page.fill('#gasto-valor', '50')
  await page.fill('#gasto-descricao', 'Luz')
  await expect(page.locator('#gasto-estado')).toHaveValue('Efetuado')
  await page.selectOption('#gasto-estado', 'Pendente')
  await expect(page.getByTestId('gasto-estado-nota')).toBeVisible()
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/gastos$/)
  // Aparece na lista dos gastos, com o estado, e o saldo não muda.
  await expect(page.getByTestId('gasto-estado-pendente')).toHaveText('Pendente')
  expect(await saldos(page)).toEqual([100000, 0])

  await abrirMenu(page)
  await expect(page.getByTestId('menu-pendente-gastos-badge')).toHaveText('1')
  // Texto à esquerda (alinhado com o Lembrete), badge à direita, ambos ao centro na vertical.
  const alinhamento = await page.evaluate(() => {
    const caixa = (s: string) => document.querySelector(s)!.getBoundingClientRect()
    const botao = caixa('[data-testid="menu-pendente-gastos"]')
    const icone = caixa('[data-testid="menu-pendente-gastos"] svg')
    const badge = caixa('[data-testid="menu-pendente-gastos-badge"]')
    const centro = (r: DOMRect) => r.top + r.height / 2
    return {
      esquerda: icone.left - botao.left,
      direita: botao.right - badge.right,
      lembrete: Math.abs(icone.left - caixa('[data-testid="menu-lembrete"] svg').left),
      vertical: Math.max(Math.abs(centro(icone) - centro(botao)), Math.abs(centro(badge) - centro(botao))),
    }
  })
  expect(alinhamento.esquerda).toBeLessThan(12)
  expect(alinhamento.direita).toBeLessThan(12)
  expect(alinhamento.lembrete).toBeLessThan(1)
  expect(alinhamento.vertical).toBeLessThan(1.5)
  await expect(page.getByTestId('menu-pendente-contas')).toHaveCount(0)
  // O total aparece no Finanças, no menu principal.
  await page.getByTestId('menu-voltar').click()
  await expect(page.getByTestId('menu-financas-badge')).toHaveText('1')
  await page.getByTestId('menu-ver-inserir').click()
  await page.getByTestId('menu-pendente-gastos').click()
  await expect(page).toHaveURL(/\/gastos\/pendentes$/)
  await expect(page.getByTestId('gasto-pendente')).toContainText('Luz')

  await atrasar(page)
  await page.getByTestId('efetuar-gasto').click()
  await confirmarDialogo(page)
  await expect(page.getByTestId('operacao-processando')).toContainText('A efetuar o gasto')
  await expect(page.getByTestId('operacao-resultado')).toHaveAttribute('data-resultado', 'sucesso')
  await expect(page.getByTestId('pendentes-vazio')).toBeVisible()
  expect(await saldos(page)).toEqual([95000, 0])
  await abrirMenu(page)
  await expect(page.getByTestId('menu-pendente-gastos')).toHaveCount(0)

  // Apagar um gasto: spinner e resultado; o valor volta para a conta.
  await page.goto('/gastos')
  await page.locator('.item').getByRole('button', { name: 'Apagar' }).click()
  await confirmarDialogo(page)
  await expect(page.getByTestId('operacao-processando')).toContainText('A apagar o gasto')
  await expect(page.getByTestId('operacao-resultado')).toContainText('Gasto apagado.')
  await expect(page.locator('.painel-lista .item')).toHaveCount(0)
  expect(await saldos(page)).toEqual([100000, 0])
})

test('gasto pendente: mudar o estado no formulário e eliminar na lista de pendentes', async ({ page }) => {
  await preparar(page)
  await page.evaluate(async () => {
    const db = window.__db!
    const conta = (await db.listar('contas'))[0]!
    for (const [descricao, valor] of [['Luz', 5000], ['Engano', 700]] as const) {
      await db.criar('gastos', {
        mes_ano: '12-2026', id_conta: conta.id_conta, moeda: 'Euro', sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Necessidade', subtipo: 'Outros', valor, descricao, estado: 'Pendente',
      })
    }
  })
  await page.goto('/gastos/pendentes')
  const linha = (nome: string) => page.getByTestId('gasto-pendente').filter({ hasText: nome })
  await linha('Engano').getByTestId('eliminar-gasto').click()
  await confirmarDialogo(page)
  await expect(page.getByTestId('gasto-pendente')).toHaveCount(1)
  expect(await saldos(page)).toEqual([100000, 0])

  await linha('Luz').getByRole('link', { name: 'Editar' }).click()
  await expect(page.locator('#gasto-estado')).toHaveValue('Pendente')
  await page.selectOption('#gasto-estado', 'Efetuado')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/gastos\/pendentes$/)
  await expect(page.getByTestId('pendentes-vazio')).toBeVisible()
  expect(await saldos(page)).toEqual([95000, 0])
})

test('transferência pendente: extrato das duas contas, menu, editar, efetuar e eliminar', async ({ page }) => {
  await preparar(page)
  const inserir = async (valor: string, descricao: string) => {
    await page.goto('/contas/movimentar?operacao=transferencia')
    await page.selectOption('#trans-origem', { label: 'Banco A' })
    await page.selectOption('#trans-destino', { label: 'Banco B' })
    await page.fill('#trans-valor', valor)
    await page.fill('#trans-descricao', descricao)
    await page.selectOption('#trans-estado', 'Pendente')
    await page.click('button[type="submit"]')
    await expect(page.getByTestId('operacao-resultado')).toContainText('Transferência pendente registada')
  }
  await inserir('30', 'Renda')
  await inserir('5', 'Engano')
  expect(await saldos(page)).toEqual([100000, 0])

  // O valor sai do saldo disponível: no formulário e no cartão da conta.
  await page.goto('/contas/movimentar?operacao=transferencia')
  await page.selectOption('#trans-origem', { label: 'Banco A' })
  await page.selectOption('#trans-destino', { label: 'Banco B' })
  await expect(page.getByTestId('saldo-disponivel')).toContainText('965,00')
  await page.fill('#trans-valor', '970')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-mensagem')).toContainText('reservada em transferências pendentes')
  await page.getByTestId('operacao-fechar').click()
  await page.goto('/contas')
  await expect(page.getByTestId('conta-disponivel')).toHaveCount(1)
  await expect(page.getByTestId('conta').first().getByTestId('conta-disponivel')).toContainText('965,00')

  // No extrato das duas contas (com o sinal de cada lado).
  await page.goto('/contas')
  const pendentes = page.getByTestId('transferencia-pendente')
  for (const [indice, sinal] of [[0, '-30,00'], [1, '30,00']] as const) {
    await page.getByTestId('conta').nth(indice).getByRole('button', { name: 'Extrato' }).click()
    await expect(pendentes).toHaveCount(2)
    await expect(pendentes.filter({ hasText: 'Renda' }).locator('.item__valor')).toContainText(sinal)
  }
  await expect(page.getByTestId('movimento')).toHaveCount(0)

  await abrirMenu(page)
  await expect(page.getByTestId('menu-pendente-contas-badge')).toHaveText('2')
  await page.getByTestId('menu-pendente-contas').click()
  await expect(page).toHaveURL(/\/contas\/pendentes$/)
  await atrasar(page)
  await pendentes.filter({ hasText: 'Engano' }).getByTestId('eliminar-transferencia').click()
  await confirmarDialogo(page)
  await expect(page.getByTestId('operacao-processando')).toBeVisible()
  await expect(pendentes).toHaveCount(1)
  expect(await saldos(page)).toEqual([100000, 0])

  // Editar o valor (continua pendente) e depois passar a Efetuado no formulário.
  await pendentes.getByTestId('editar-transferencia-pendente').click()
  await expect(page.locator('#trans-valor')).toHaveValue('30')
  await expect(page.locator('#trans-estado')).toHaveValue('Pendente')
  await page.fill('#trans-valor', '40')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/contas\/pendentes$/)
  await expect(pendentes).toContainText('40,00')
  await pendentes.getByTestId('editar-transferencia-pendente').click()
  await expect(page.locator('#trans-valor')).toHaveValue('40')
  await page.selectOption('#trans-estado', 'Efetuado')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/contas$/)
  expect(await saldos(page)).toEqual([96000, 4000])

  // Efetuar pelo botão.
  await inserir('10', 'Outra')
  await page.goto('/contas/pendentes')
  await page.getByTestId('efetuar-transferencia').click()
  await confirmarDialogo(page)
  await expect(page.getByTestId('pendentes-vazio')).toBeVisible()
  expect(await saldos(page)).toEqual([95000, 5000])
})
