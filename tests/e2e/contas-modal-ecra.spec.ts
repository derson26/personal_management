import { expect, test } from './ajudantes'

test('modal «Atualizar valor atual» ocupa o ecrã e a página não desliza por trás', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50003500001234567890123' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', valor: 500000, nome: 'Ordem' })
    // Várias contas para a página ser mais alta do que o ecrã.
    for (let i = 0; i < 6; i++) {
      await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', valor: 1000, nome: `Extra ${i}` })
    }
    const poupanca = await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Investimento',
      id_conta_mae: ordem.id_conta,
      valor: 100000,
      nome: 'Poupança Investimento',
    })
    await db.investir({ id_conta: poupanca.id_conta, valor: 30000, data: '2026-10-01' })
  })
  await page.goto('/contas')
  const conta = page.getByTestId('conta').filter({ hasText: 'Poupança Investimento' })
  await conta.scrollIntoViewIfNeeded()
  await conta.getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByRole('button', { name: /Atualizar valor atual/ }).click()

  const modal = page.getByTestId('valor-atual-modal')
  await expect(modal).toBeVisible()

  const estado = await page.evaluate(() => {
    const fundo = document.querySelector<HTMLElement>('.modal-fundo')!.getBoundingClientRect()
    const caixa = document.querySelector<HTMLElement>('[data-testid="valor-atual-modal"]')!.getBoundingClientRect()
    return {
      fundo: { top: fundo.top, left: fundo.left, width: fundo.width, height: fundo.height },
      caixa: { top: caixa.top, bottom: caixa.bottom },
      overflow: getComputedStyle(document.documentElement).overflow,
    }
  })
  expect(estado.fundo).toEqual({ top: 0, left: 0, width: 390, height: 700 })
  expect(estado.caixa.top).toBeGreaterThanOrEqual(0)
  expect(estado.caixa.bottom).toBeLessThanOrEqual(700)
  // A roda do rato (ou o dedo) sobre o fundo não desliza a página.
  const antes = await page.evaluate(() => window.scrollY)
  await page.mouse.move(10, 690)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(antes)
  expect(estado.overflow).toBe('hidden')

  // Ao fechar, a página volta a deslizar.
  await modal.getByRole('button', { name: /Cancelar/ }).click()
  await expect(modal).toHaveCount(0)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden')
})

test('«Atualizar valor atual» com rede lenta: um só toque guarda e o botão mostra «A guardar…»', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50003500001234567890123' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', valor: 500000, nome: 'Ordem' })
    const poupanca = await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Investimento',
      id_conta_mae: ordem.id_conta,
      valor: 100000,
      nome: 'Poupança Investimento',
    })
    await db.investir({ id_conta: poupanca.id_conta, valor: 30000, data: '2026-10-01' })
  })
  await page.goto('/contas')
  const conta = page.getByTestId('conta').filter({ hasText: 'Poupança Investimento' })
  await conta.getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByRole('button', { name: /Atualizar valor atual/ }).click()
  const modal = page.getByTestId('valor-atual-modal')
  await page.locator('#valor-atual-input').fill('350')

  // Rede lenta (telemóvel): cada pedido ao espaço demora 1,5 s.
  let operacoes = 0
  await page.route('**/api/espacos/**', async (rota) => {
    if (rota.request().url().includes('/operacao')) operacoes++
    await new Promise((fim) => setTimeout(fim, 1500))
    await rota.continue()
  })

  await modal.getByRole('button', { name: 'Salvar' }).click()
  // Enquanto guarda: o botão mostra que está a guardar e não aceita outro toque.
  const aGuardar = modal.getByRole('button', { name: 'A guardar…' })
  await expect(aGuardar).toBeDisabled()
  await aGuardar.click({ force: true }).catch(() => {})

  await expect(modal).toHaveCount(0, { timeout: 15_000 })
  await expect(conta).toContainText('350,00 €')
  expect(operacoes).toBe(1)
})

test('popup «Ações inseridas»: desliza só por dentro, sem desfoque do fundo nem touch-action restrito', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    for (let i = 0; i < 6; i++) await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: `PT6${i}`, nome: `Extra ${i}`, valor: 1000 })
    const p = await db.criar('contas', {
      ...base, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Investimento', id_conta_mae: ordem.id_conta,
      iban_id: 'PT51', nome: 'Poupança Invest', valor: 0, valor_investido: 10000,
    })
    for (let i = 0; i < 5; i++) {
      await db.criar('posicoes-investimento', {
        id_conta: p.id_conta, tipo: 'Ação', ticker: `A${i}`, nome: `Ação ${i}`, industria: 'Tecnologia', quantidade: 2,
        preco_medio: 1000, preco_ultimo: 1100, estrategia: 'Manter', pais: 'EUA', bolsa_nome: 'NASDAQ', bolsa_codigo: 'XNAS',
      })
    }
  })
  await page.goto('/contas')
  await page.getByTestId('conta').filter({ hasText: 'Poupança Invest' }).getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  const popup = page.getByTestId('popup-acoes')
  await expect(popup.getByTestId('acao')).toHaveCount(5)

  // Estilos que tornavam o scroll lento no iPhone.
  const estilo = await page.evaluate(() => ({
    filtro: getComputedStyle(document.querySelector('.modal-fundo')!).backdropFilter,
    toque: getComputedStyle(document.querySelector('.modal--acoes')!).touchAction,
  }))
  expect(estilo.filtro).toBe('none')
  expect(estilo.toque).toBe('auto')

  // A roda (ou o dedo) desliza o popup; a página por trás fica parada.
  const paginaAntes = await page.evaluate(() => window.scrollY)
  const caixa = (await popup.boundingBox())!
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height - 40)
  await page.mouse.wheel(0, 500)
  await expect.poll(() => popup.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(paginaAntes)
  // O cabeçalho do popup continua fixo no topo.
  const topoCabecalho = await page.getByTestId('cabecalho-acoes').evaluate((el) => el.getBoundingClientRect().top)
  expect(Math.abs(topoCabecalho - caixa.y)).toBeLessThan(3)
})
