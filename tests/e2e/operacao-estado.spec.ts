import { expect, test } from './ajudantes'

async function prepararPlano(page: import('@playwright/test').Page, comRendimento = false) {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
  })
  if (comRendimento) {
    await page.evaluate(async () => {
      const db = window.__db!
      const conta = (await db.listar('contas'))[0]!
      await db.criar('rendimentos', {
        mes_ano: '12-2026',
        id_conta: conta.id_conta,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_rendimento: 'Salario',
        valor: 50000,
        descricao: 'Salário',
      })
    })
  }
}

/** Atrasa as escritas para o spinner ficar visível. */
async function atrasarEscritas(page: import('@playwright/test').Page) {
  await page.route('**/api/espacos/*/operacao', async (rota) => {
    await new Promise((r) => setTimeout(r, 800))
    await rota.continue()
  })
}

test('rendimento e gasto: spinner enquanto processa e popup de sucesso no fim', async ({ page }) => {
  await prepararPlano(page)
  await atrasarEscritas(page)

  await page.goto('/rendimentos/inserir')
  await page.fill('#rend-valor', '200')
  await page.fill('#rend-descricao', 'Salário')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-processando')).toBeVisible()
  await expect(page.getByTestId('operacao-processando')).toContainText('A registar o rendimento')
  await expect(page).toHaveURL(/\/rendimentos$/)
  await expect(page.getByTestId('operacao-processando')).toHaveCount(0)
  const popup = page.getByTestId('operacao-resultado')
  await expect(popup).toHaveAttribute('data-resultado', 'sucesso')
  await expect(popup).toContainText('Rendimento registado com sucesso.')
  // Fecha sozinho.
  await expect(popup).toHaveCount(0, { timeout: 6000 })

  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Necessidade')
  await page.fill('#gasto-valor', '10')
  await page.fill('#gasto-descricao', 'Pão')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-processando')).toBeVisible()
  await expect(page).toHaveURL(/\/gastos$/)
  await expect(popup).toHaveAttribute('data-resultado', 'sucesso')
  await expect(popup).toContainText('Gasto registado com sucesso.')
  await page.getByTestId('operacao-fechar').click()
  await expect(popup).toHaveCount(0)
})

test('gasto recusado pelo servidor: popup de erro que fica até fechar', async ({ page }) => {
  await prepararPlano(page, true)
  await page.route('**/api/espacos/*/operacao', (rota) =>
    rota.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ statusCode: 400, statusMessage: 'Recusado', data: { mensagem: 'Saldo insuficiente' } }),
    }),
  )

  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Necessidade')
  await page.fill('#gasto-valor', '10')
  await page.click('button[type="submit"]')
  const popup = page.getByTestId('operacao-resultado')
  await expect(popup).toHaveAttribute('data-resultado', 'erro')
  await expect(popup.getByTestId('operacao-mensagem')).not.toBeEmpty()
  await expect(page).toHaveURL(/\/gastos\/inserir/)
  await page.waitForTimeout(3500)
  await expect(popup).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  // O erro também fica no formulário.
  await expect(page.locator('.aviso--erro').first()).toBeVisible()
})

test('transferência: spinner enquanto processa, popup de sucesso e popup de erro', async ({ page }) => {
  await prepararPlano(page)
  await page.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT51',
      valor: 0,
      nome: 'Outra',
    })
  })
  await atrasarEscritas(page)

  await page.goto('/contas/movimentar?operacao=transferencia')
  await page.selectOption('#trans-origem', { label: 'Ordem' })
  await page.selectOption('#trans-destino', { label: 'Outra' })
  await page.fill('#trans-valor', '100')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-processando')).toContainText('A transferir')
  const popup = page.getByTestId('operacao-resultado')
  await expect(popup).toHaveAttribute('data-resultado', 'sucesso')
  await expect(popup).toContainText('Transferência registada')
  await expect(page.getByTestId('operacao-processando')).toHaveCount(0)
  const saldos = () => page.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.valor))
  expect(await saldos()).toEqual([90000, 10000])

  // Sem saldo: o popup de erro fica até fechar, o erro fica no formulário e o valor não se perde.
  await page.fill('#trans-valor', '5000')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-processando')).toBeVisible()
  await expect(popup).toHaveAttribute('data-resultado', 'erro')
  await page.getByTestId('operacao-fechar').click()
  await expect(page.locator('.aviso--erro').first()).toBeVisible()
  await expect(page.locator('#trans-valor')).toHaveValue('5000')
  expect(await saldos()).toEqual([90000, 10000])
})

test('depósito e levantamento: spinner enquanto processam e popup do resultado', async ({ page }) => {
  await prepararPlano(page)
  await page.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Carteira',
      iban_id: 'IBAN_CARTEIRA',
      valor: 0,
      nome: 'Bolso',
    })
  })
  await atrasarEscritas(page)
  const spinner = page.getByTestId('operacao-processando')
  const popup = page.getByTestId('operacao-resultado')
  const saldos = () =>
    page.evaluate(async () =>
      Object.fromEntries((await window.__db!.listar('contas')).map((c) => [c.nome, c.valor] as [string, number])),
    )

  await page.goto('/contas/movimentar?operacao=deposito')
  await page.selectOption('#dep-conta', { label: 'Ordem' })
  await page.fill('#dep-valor', '50')
  await page.click('button[type="submit"]')
  await expect(spinner).toContainText('A registar')
  await expect(popup).toHaveAttribute('data-resultado', 'sucesso')
  await expect(popup).toContainText('Depósito registado.')
  expect(await saldos()).toEqual({ Ordem: 105000, Bolso: 0 })

  await page.goto('/contas/movimentar?operacao=levantamento')
  await page.getByLabel('Valor a levantar').fill('20')
  await page.click('button[type="submit"]')
  await expect(spinner).toContainText('A registar')
  await expect(popup).toHaveAttribute('data-resultado', 'sucesso')
  await expect(popup).toContainText('Levantamento registado.')
  expect(await saldos()).toEqual({ Ordem: 103000, Bolso: 2000 })

  // Recusado pelo servidor: popup de erro, erro no formulário e o valor não se perde.
  await page.route('**/api/espacos/*/operacao', (rota) =>
    rota.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ statusCode: 400, statusMessage: 'Recusado', data: { mensagem: 'Saldo insuficiente' } }),
    }),
  )
  await page.getByLabel('Valor a levantar').fill('30')
  await page.click('button[type="submit"]')
  await expect(popup).toHaveAttribute('data-resultado', 'erro')
  await page.getByTestId('operacao-fechar').click()
  await expect(page.locator('.aviso--erro').first()).toBeVisible()
  await expect(page.getByLabel('Valor a levantar')).toHaveValue('30')
  expect(await saldos()).toEqual({ Ordem: 103000, Bolso: 2000 })
})
