import { expect, test, textoDoPdf } from './ajudantes'

test('lembretes de rendimentos: inserir, badges, PDF, plano novo e excluir', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const plano = { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }
    await window.__db!.criar('planos', plano)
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

  // Formulário do rendimento, sem conta nem subtipo; a categoria só no «Por Categoria».
  await page.getByTestId('lembretes-aba-inserir').click()
  await expect(page.locator('#lembrete-plano')).toHaveValue('11-2026|EUR')
  await expect(page.locator('#lembrete-subtipo, #lembrete-conta, #lembrete-categoria')).toHaveCount(0)
  await page.locator('#lembrete-data').fill('2020-11-30')
  await page.locator('#lembrete-valor').fill('1500')
  await page.locator('#lembrete-descricao').fill('Ordenado')
  await page.getByTestId('inserir-lembrete').click()
  await expect(page).toHaveURL(/\/rendimentos\/lembretes$/)

  await page.getByTestId('lembretes-aba-inserir').click()
  await page.locator('#lembrete-data').fill('2099-11-10')
  await page.locator('#lembrete-tipo').selectOption('Por Categoria')
  await page.locator('#lembrete-categoria').selectOption('Lazer')
  await page.locator('#lembrete-valor').fill('100')
  await page.locator('#lembrete-descricao').fill('Prenda')
  await page.getByTestId('inserir-lembrete').click()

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
  await page.locator('#lembrete-estado').selectOption('Recebido')
  await page.getByTestId('inserir-lembrete').click()
  await expect(item.first().getByTestId('lembrete-estado')).toHaveText('Recebido')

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
