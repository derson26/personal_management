import { expect, test, textoDoPdf } from './ajudantes'

test('lembretes de rendimentos: editar, badges, PDF, plano novo e excluir', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const plano = { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await window.__db!.criar('planos', plano)
    await window.__db!.criar('percentagens-plano', {
      mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
    await window.__db!.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco A' })
    // Um lembrete de gasto: não se mistura com os dos rendimentos.
    await window.__db!.criar('lembretes-gasto', {
      ...plano, tipo_de_gasto: 'Necessidade', subtipo: 'Habitação', valor: 65000, descricao: 'Renda', data: '2099-11-08',
    })
  })

  const menu = page.locator('#menu-principal')
  await page.locator('.topo__botao').click()
  await menu.getByTestId('menu-ver-inserir').click()
  await expect(menu.getByTestId('menu-lembrete-rendimentos').locator('.menu__badge')).toHaveCount(0)
  await menu.getByTestId('menu-lembrete-rendimentos').click()
  await expect(page).toHaveURL(/\/rendimentos\/lembretes$/)
  await expect(page.getByTestId('lembretes-vazio')).toBeVisible()

  await page.evaluate(async () => {
    await window.__db!.criar('lembretes-rendimento', {
      mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_rendimento: 'Salario',
      valor: 150000, descricao: 'Ordenado', data: '2020-11-30',
    })
  })
  await page.evaluate(async () => {
    await window.__db!.criar('lembretes-rendimento', {
      mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer',
      valor: 10000, descricao: 'Prenda', data: '2099-11-10',
    })
  })

  const item = page.getByTestId('lembrete')
  await expect(item).toHaveCount(2)
  await expect(item.first()).toContainText('Ordenado')
  await expect(item.first().getByTestId('lembrete-tipo')).toHaveText('Salário')
  await expect(item.nth(1).getByTestId('lembrete-corpo')).toContainText('Lazer')
  await expect(page.getByTestId('lembretes-total')).toContainText(/1.?600,00/)

  // Não Recebido por omissão; passa a Recebido ao editar.
  await expect(item.first().getByTestId('lembrete-estado')).toHaveText('Não Recebido')
  await item.first().getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-valor')).toHaveValue(/1.?500/)
  // Formulário do rendimento, sem conta nem subtipo; a categoria só no «Por Categoria».
  await expect(page.locator('#lembrete-subtipo, #lembrete-conta, #lembrete-categoria')).toHaveCount(0)
  await page.locator('#lembrete-estado').selectOption('Recebido')
  // Com «Recebido» pede a conta de destino e, ao guardar, regista o rendimento.
  await expect(page.getByTestId('lembrete-pagamento')).toContainText('Conta de destino')
  await expect(page.locator('#lembrete-data-pagamento')).toHaveValue('2020-11-30')
  await page.locator('#lembrete-conta').selectOption({ index: 1 })
  await page.getByTestId('guardar-lembrete').click()
  await expect(page.getByTestId('operacao-resultado')).toHaveAttribute('data-resultado', 'sucesso')
  await expect(item.first().getByTestId('lembrete-estado')).toHaveText('Recebido')
  const criado = await page.evaluate(async () => ({
    rendimentos: (await window.__db!.listar('rendimentos')).map((r) => [r.descricao, r.valor, r.data]),
    saldo: (await window.__db!.listar('contas'))[0]!.valor,
  }))
  expect(criado).toEqual({ rendimentos: [['Ordenado', 150000, '2020-11-30']], saldo: 150000 })
  // Ligado: o estado já não se muda no lembrete.
  await item.first().getByTestId('editar-lembrete').click()
  await expect(page.locator('#lembrete-estado')).toBeDisabled()
  await expect(page.getByTestId('lembrete-ligado')).toBeVisible()
  await page.goto('/rendimentos/lembretes')

  const lista = page.getByTestId('lembretes-lista')
  await lista.getByTestId('pdf-menu').click()
  const pdf = await textoDoPdf(page, lista.getByTestId('pdf-descarregar'))
  for (const texto of ['Lembretes de rendimentos', 'Ordenado', 'Prenda']) expect(pdf).toContain(texto)
  expect(pdf).not.toContain('Renda')

  await page.locator('#filtro-lembrete-tipo').selectOption('Salario')
  await expect(item).toHaveCount(1)
  await page.getByTestId('limpar-filtros-lembretes').click()

  // Badges de cada secção; o Finanças soma todos.
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-financas-badge')).toHaveText('3')
  await menu.getByTestId('menu-ver-inserir').click()
  await expect(menu.getByTestId('menu-lembrete-rendimentos-badge-passados')).toHaveText('1')
  await expect(menu.getByTestId('menu-lembrete-rendimentos-badge-por-vir')).toHaveText('1')
  await expect(menu.getByTestId('menu-lembrete').locator('.menu__badge')).toHaveText('1')
  await page.locator('.topo__botao').click()

  // Plano novo: passam para ele, por receber.
  const copiados = await page.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    return window.__db!.listar('lembretes-rendimento', { mes_ano: '12-2026' })
  })
  expect(copiados.map((l) => [l.descricao, l.data, l.estado])).toEqual([
    ['Ordenado', '2020-12-30', 'Não Recebido'],
    ['Prenda', '2099-12-10', 'Não Recebido'],
  ])
  await page.goto('/rendimentos/lembretes')
  await expect(item).toHaveCount(2)
  await page.getByTestId('excluir-lembrete').first().click()
  await page.locator('.modal').getByRole('button', { name: 'Confirmar' }).click()
  await expect(item).toHaveCount(1)
})
