import { expect, test } from './ajudantes'

test('ações: só aparecem com «Ações → Ver ações» e são paginadas', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', valor: 0 }
    const corretora = await db.criar('contas', { ...base, iban_id: 'PT01', nome: 'Corretora' })
    await db.criar('contas', { ...base, iban_id: 'PT02', nome: 'Vazia' })
    for (let i = 1; i <= 7; i++) {
      await db.criar('posicoes-investimento', {
        id_conta: corretora.id_conta,
        tipo: 'Ação',
        ticker: `Ativo ${i}`,
        nome: `Ativo ${i}`,
        industria: 'Tecnologia',
        quantidade: i,
      })
    }
  })
  await page.goto('/contas')
  const corretora = page.locator('li.item', { hasText: 'Corretora' }).first()
  const vazia = page.locator('li.item', { hasText: 'Vazia' }).first()
  await expect(corretora).toBeVisible()
  // Escondidas por omissão.
  await expect(page.getByTestId('acao')).toHaveCount(0)

  // Conta sem ações: «Ver ações» desativado.
  await vazia.getByRole('button', { name: /Ações/ }).first().click()
  await expect(page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('menu-acoes-conta')).toHaveCount(0)

  await corretora.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  // As ações abrem num popup (não dentro do cartão da conta).
  const popup = page.getByTestId('popup-acoes')
  await expect(popup).toBeVisible()
  await expect(corretora.getByTestId('acao')).toHaveCount(0)
  await expect(page.getByTestId('acao')).toHaveCount(5)
  await expect(page.getByTestId('total-acoes')).toHaveText('7')
  await expect(page.getByTestId('total-unidades')).toContainText('28 un no total')
  await expect(page.getByText('Página 1 de 2')).toBeVisible()

  // PDF das ações (todas, não só a página) e Imprimir.
  const [download] = await Promise.all([page.waitForEvent('download'), popup.getByTestId('pdf-descarregar').click()])
  expect(download.suggestedFilename()).toMatch(/analise-acoes-\d+-.*\.pdf/)
  const bytes = await (await import('node:fs/promises')).readFile((await download.path())!)
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF')
  await expect(popup.getByTestId('pdf-imprimir')).toBeEnabled()
  await page.getByRole('button', { name: /Seguinte/ }).click()
  await expect(page.getByTestId('acao')).toHaveCount(2)
  await page.locator('[id^="acoes-por-pagina-"]').selectOption('0')
  await expect(page.getByTestId('acao')).toHaveCount(7)

  // O cabeçalho (título, totais, PDF, Fechar e pesquisa) fica fixo ao deslizar a lista.
  // (janela baixa para a lista de 7 ações ter de deslizar também no desktop)
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 480 })
  const cabecalho = popup.getByTestId('cabecalho-acoes')
  const topoAntes = (await cabecalho.boundingBox())!.y
  await popup.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect.poll(async () => popup.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(Math.abs((await cabecalho.boundingBox())!.y - topoAntes)).toBeLessThan(2)
  await expect(cabecalho.getByTestId('pesquisa-acoes')).toBeInViewport()

  // Fechar fecha o popup.
  await popup.getByTestId('fechar-acoes').click()
  await expect(popup).toHaveCount(0)
  await expect(page.getByTestId('acao')).toHaveCount(0)

  // Escape também fecha.
  await corretora.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  await expect(popup).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
})

test('extrato: paginado (10 por página)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const ordem = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 0,
      nome: 'Ordem',
    })
    // Os movimentos precisam de um plano ativo (contam para ele, seja qual for a data).
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    for (let i = 1; i <= 12; i++) {
      await db.criar('movimentos', {
        id_conta: ordem.id_conta,
        tipo_operacao: 'Depósito',
        data: `2026-10-${String(i).padStart(2, '0')}`,
        descricao: `Depósito ${i}`,
        valor: 100,
      })
    }
  })
  await page.goto('/contas')
  await page.locator('li.item', { hasText: 'Ordem' }).first().getByRole('button', { name: 'Extrato' }).click()
  await expect(page.getByTestId('movimento')).toHaveCount(10)
  await expect(page.getByText('Página 1 de 2')).toBeVisible()
  await page.getByRole('button', { name: /Seguinte/ }).click()
  await expect(page.getByTestId('movimento')).toHaveCount(2)
  // O mais antigo fica na última página.
  await expect(page.getByTestId('movimento').last()).toContainText('Depósito 1')
})

test('ações: «Ver» abre o detalhe de uma ação', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const corretora = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      valor: 0,
      iban_id: 'PT03',
      nome: 'Corretora',
    })
    await db.criar('posicoes-investimento', {
      id_conta: corretora.id_conta,
      tipo: 'Ação',
      ticker: 'Apple',
      nome: 'Apple',
      industria: 'Tecnologia',
      isin: 'US0378331005',
      quantidade: 3,
      data_compra: '2026-10-15',
    })
  })
  await page.goto('/contas')
  const corretora = page.locator('li.item', { hasText: 'Corretora' }).first()
  await corretora.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  await page.getByTestId('ver-acao').click()
  const detalhe = page.getByTestId('acao-detalhe')
  await expect(detalhe).toBeVisible()
  await expect(detalhe).toContainText('Apple')
  await expect(detalhe).toContainText('Tecnologia')
  await expect(detalhe).toContainText('US0378331005')
  await expect(detalhe).toContainText('15/10/2026')
  await expect(detalhe.getByTestId('editar-acao-detalhe')).toBeVisible()
  await detalhe.getByRole('button', { name: 'Fechar' }).click()
  await expect(detalhe).toHaveCount(0)
})
