import { expect, test, textoDoPdf } from './ajudantes'

test('lembretes de gastos: inserir, badge no menu, passam para o plano novo e excluem-se', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  // Menu Finanças › Gastos › Lembrete (sem lembretes: sem badge).
  const menu = page.locator('#menu-principal')
  await page.locator('.topo__botao').click()
  await menu.getByTestId('menu-ver-inserir').click()
  await expect(menu.getByTestId('menu-lembrete-badge')).toHaveCount(0)
  await menu.getByTestId('menu-lembrete').click()
  await expect(page).toHaveURL(/\/gastos\/lembretes$/)

  // O formulário é o do gasto, sem a conta; a data é a do lembrete.
  await expect(page.locator('#lembrete-plano')).toHaveValue('11-2026|EUR')
  await expect(page.locator('#gasto-conta, #lembrete-conta')).toHaveCount(0)
  await page.locator('#lembrete-data').fill('2026-11-08')
  await page.locator('#lembrete-valor').fill('650')
  await page.locator('#lembrete-descricao').fill('Renda da casa')
  await page.getByTestId('inserir-lembrete').click()

  const item = page.getByTestId('lembrete')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText('Renda da casa')
  await expect(item.getByTestId('lembrete-data')).toHaveText('08/11/2026')
  await expect(item.getByTestId('lembrete-valor')).toContainText('650,00')
  await expect(page.getByTestId('lembretes-total')).toContainText('650,00')

  // PDF dos lembretes do plano: Descarregar, Imprimir e Enviar por email.
  const lista = page.getByTestId('lembretes-lista')
  await lista.getByTestId('pdf-menu').click()
  await expect(lista.getByTestId('pdf-imprimir')).toBeEnabled()
  await expect(lista.getByTestId('pdf-email')).toBeVisible()
  const pdf = await textoDoPdf(page, lista.getByTestId('pdf-descarregar'))
  for (const texto of ['Lembretes de gastos', 'Novembro 2026 (EUR)', 'Renda da casa', '08/11/2026', '650,00 EUR', 'Total']) {
    expect(pdf).toContain(texto)
  }

  // Filtros: pesquisa, tipo, subtipo e quando; a lista e o total seguem-nos.
  await page.locator('#lembrete-data').fill('2026-11-20')
  await page.locator('#lembrete-tipo').selectOption('Lazer')
  await page.locator('#lembrete-subtipo').selectOption('Comunicação e Subscrição')
  await page.locator('#lembrete-valor').fill('35')
  await page.locator('#lembrete-descricao').fill('Ginásio')
  await page.getByTestId('inserir-lembrete').click()
  await expect(item).toHaveCount(2)
  await expect(page.getByTestId('lembretes-filtros')).toBeVisible()
  await page.locator('#filtro-lembrete-pesquisa').fill('ginasio')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText('Ginásio')
  await expect(page.getByTestId('lembretes-filtrados')).toHaveText('1 de 2 lembretes')
  await expect(page.getByTestId('lembretes-total')).toContainText('35,00')
  await page.locator('#filtro-lembrete-pesquisa').fill('')
  await page.locator('#filtro-lembrete-tipo').selectOption('Necessidade')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText('Renda da casa')
  await page.locator('#filtro-lembrete-subtipo').selectOption('Comunicação e Subscrição')
  await expect(page.getByTestId('lembretes-sem-resultados')).toBeVisible()
  await page.getByTestId('limpar-filtros-lembretes').click()
  await expect(item).toHaveCount(2)
  await expect(page.getByTestId('lembretes-filtrados')).toHaveCount(0)
  await page.getByTestId(`excluir-lembrete`).nth(1).click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(item).toHaveCount(1)

  // Badge com o n.º de lembretes do plano ativo.
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-financas-badge')).toHaveText('1')
  await menu.getByTestId('menu-ver-inserir').click()
  await expect(menu.getByTestId('menu-lembrete-badge')).toHaveText('1')
  await page.locator('.topo__botao').click()

  // Plano novo: o lembrete passa para ele, com a data no mês novo.
  const copiados = await page.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    return window.__db!.listar('lembretes-gasto', { mes_ano: '12-2026' })
  })
  expect(copiados.map((l) => [l.descricao, l.data])).toEqual([['Renda da casa', '2026-12-08']])

  // Excluir no plano novo (o ativo).
  await page.goto('/gastos/lembretes')
  await expect(page.locator('#lembrete-plano')).toHaveValue('12-2026|EUR')
  await expect(page.getByTestId('lembrete')).toHaveCount(1)
  await page.getByTestId('excluir-lembrete').click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByTestId('lembretes-vazio')).toBeVisible()
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-financas-badge')).toHaveCount(0)
})
