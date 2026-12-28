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
  await expect(menu.getByTestId('menu-lembrete').locator('.menu__badge')).toHaveCount(0)
  await menu.getByTestId('menu-lembrete').click()
  await expect(page).toHaveURL(/\/gastos\/lembretes$/)

  // Abre no Ver; o formulário está no Inserir.
  await expect(page.getByTestId('lembretes-vazio')).toBeVisible()
  await expect(page.getByTestId('lembretes-form')).toHaveCount(0)
  await page.getByTestId('lembretes-aba-inserir').click()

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

  // Pago/Não Pago: por omissão Não Pago; muda-se ao editar e vê-se à direita no rodapé.
  const estado = item.getByTestId('lembrete-estado')
  await expect(estado).toHaveText('Não Pago')
  await page.getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-estado')).toHaveValue('Não Pago')
  await page.locator('#lembrete-estado').selectOption('Pago')
  await page.getByTestId('inserir-lembrete').click()
  await expect(estado).toHaveText('Pago')
  await expect(item.getByTestId('lembrete-rodape')).toContainText('Inserido por:')
  const caixaItem = (await item.boundingBox())!
  const caixaEstado = (await estado.boundingBox())!
  expect(caixaItem.x + caixaItem.width - caixaEstado.x - caixaEstado.width).toBeLessThan(16)
  await page.getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-estado')).toHaveValue('Pago')
  await page.getByTestId('lembretes-aba-inserir').click()
  await expect(page.locator('#lembrete-estado')).toHaveValue('Não Pago')
  await page.getByTestId('lembretes-aba-ver').click()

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
  await page.getByTestId('lembretes-aba-inserir').click()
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
  await expect(menu.getByTestId('menu-lembrete').locator('.menu__badge')).toHaveText('1')
  await page.locator('.topo__botao').click()

  // Plano novo: o lembrete passa para ele, com a data no mês novo.
  const copiados = await page.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    return window.__db!.listar('lembretes-gasto', { mes_ano: '12-2026' })
  })
  expect(copiados.map((l) => [l.descricao, l.data, l.estado])).toEqual([['Renda da casa', '2026-12-08', 'Não Pago']])

  // Excluir no plano novo (o ativo).
  await page.goto('/gastos/lembretes')
  await expect(page.locator('#lembretes-plano')).toHaveValue('12-2026|EUR')
  await expect(page.getByTestId('lembrete')).toHaveCount(1)
  await page.getByTestId('excluir-lembrete').click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByTestId('lembretes-vazio')).toBeVisible()
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-financas-badge')).toHaveCount(0)
})

test('lembretes: badges por data, Ver/Inserir fixos ao deslizar e editar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const plano = { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await window.__db!.criar('planos', plano)
    const base = { ...plano, tipo_de_gasto: 'Necessidade', subtipo: 'Habitação', valor: 1000 }
    for (let i = 0; i < 2; i++) await window.__db!.criar('lembretes-gasto', { ...base, descricao: `Antigo ${i}`, data: '2020-01-0' + (i + 1) })
    for (let i = 0; i < 5; i++) await window.__db!.criar('lembretes-gasto', { ...base, descricao: `Futuro ${i}`, data: '2099-01-0' + (i + 1) })
  })

  // Verde: já passaram; vermelho: ainda não. O Finanças mostra o total.
  const menu = page.locator('#menu-principal')
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-financas-badge')).toHaveText('7')
  await menu.getByTestId('menu-ver-inserir').click()
  const passados = menu.getByTestId('menu-lembrete-badge-passados')
  const porVir = menu.getByTestId('menu-lembrete-badge-por-vir')
  await expect(passados).toHaveText('2')
  await expect(passados).toHaveCSS('background-color', 'rgb(21, 128, 61)')
  await expect(porVir).toHaveText('5')
  await expect(porVir).toHaveCSS('background-color', 'rgb(239, 68, 68)')
  await menu.getByTestId('menu-lembrete').click()

  // Ver ativo por omissão; os botões ficam fixos por baixo da barra superior.
  const abas = page.getByTestId('lembretes-abas')
  await expect(page.getByTestId('lembretes-aba-ver')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('lembrete')).toHaveCount(7)

  // O valor, o Excluir e o Pago/Não Pago acabam na mesma linha, à direita do cartão.
  const cartao = page.getByTestId('lembrete').first()
  const direita = async (id: string) => {
    const caixa = (await cartao.getByTestId(id).boundingBox())!
    return caixa.x + caixa.width
  }
  const margem = await direita('lembrete-estado')
  expect(Math.abs((await direita('lembrete-valor')) - margem)).toBeLessThan(2)
  expect(Math.abs((await direita('excluir-lembrete')) - margem)).toBeLessThan(2)

  // Editar e Excluir juntos, em todos os tamanhos de ecrã.
  const excluir = (await cartao.getByTestId('excluir-lembrete').boundingBox())!
  expect(excluir.x - (await direita('editar-lembrete'))).toBeLessThan(16)

  // Um traço separa o cabeçalho (descrição e valor), o corpo e o rodapé.
  await expect(cartao.getByTestId('lembrete-cabecalho')).toContainText('Antigo 0')
  await expect(cartao.getByTestId('lembrete-cabecalho')).toContainText('10,00')
  await expect(cartao.getByTestId('lembrete-corpo').getByTestId('editar-lembrete')).toBeVisible()
  for (const parte of ['lembrete-corpo', 'lembrete-rodape']) {
    await expect(cartao.getByTestId(parte)).toHaveCSS('border-top-width', '2px')
    await expect(cartao.getByTestId(parte)).toHaveCSS('border-top-style', 'dashed')
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  await expect(abas).toBeInViewport({ ratio: 1 })
  const topo = (await page.locator('.topo').boundingBox())!
  const caixa = (await abas.boundingBox())!
  expect(caixa.y).toBeGreaterThanOrEqual(topo.y + topo.height)
  expect(caixa.y).toBeLessThan(topo.y + topo.height + 20)

  // Editar abre o formulário no topo; sair para o Inserir limpa-o.
  await page.getByTestId('editar-lembrete').last().click()
  await expect(page.locator('#lembrete-descricao')).toHaveValue('Futuro 4')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.getByTestId('lembretes-aba-inserir').click()
  await expect(page.locator('#lembrete-descricao')).toHaveValue('')
  await page.getByTestId('lembretes-aba-ver').click()

  // Guardar a edição volta ao Ver com a mensagem.
  await page.getByTestId('editar-lembrete').first().click()
  await expect(page.locator('#lembrete-descricao')).toHaveValue('Antigo 0')
  await page.locator('#lembrete-descricao').fill('Renda')
  await page.getByTestId('inserir-lembrete').click()
  await expect(page.getByTestId('lembretes-lista')).toContainText('Lembrete atualizado.')
  await expect(page.getByTestId('lembrete').first()).toContainText('Renda')
  await expect(page.getByTestId('lembrete')).toHaveCount(7)
})
