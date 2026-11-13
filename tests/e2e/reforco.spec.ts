import { expect, test } from './ajudantes'

test('os reforços somam-se e podem ser editados sem deixar a categoria negativa', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idPerc = await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const perc = await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    return perc.id_percentagem_plano
  })

  const reforcoNecessidade = async () =>
    page.evaluate(async () => (await window.__db!.listar('percentagens-plano'))[0]!.reforco_necessidade)

  // 1.º reforço: +50 €.
  await page.goto('/planos/reforcar')
  await page.fill('#reforco-necessidade', '50')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('50,00')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)
  expect(await reforcoNecessidade()).toBe(5000)

  // 2.º reforço: +20 € soma-se ao anterior (70 €), não o substitui.
  await page.goto('/planos/reforcar')
  await expect(page.locator('#reforco-necessidade')).toHaveValue('0')
  await page.fill('#reforco-necessidade', '20')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('70,00')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)
  expect(await reforcoNecessidade()).toBe(7000)

  // Editar: com 30 € gastos em Necessidade, o reforço (70 €) pode baixar até 30 €.
  await page.evaluate(async () => {
    const db = window.__db!
    const conta = (await db.listar('contas'))[0]!
    await db.criar('gastos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Outros',
      valor: 3000,
      descricao: 'Supermercado',
    })
  })
  await page.goto('/planos/reforcar')
  await page.getByTestId('reforco-editar-necessidade').click()
  await expect(page.locator('#reforco-necessidade')).toHaveValue('70')
  await expect(page.getByTestId('reforco-minimo-necessidade')).toContainText('30,00')

  // Abaixo do mínimo: o ecrã não deixa guardar.
  await page.fill('#reforco-necessidade', '20')
  await expect(page.locator('button[type="submit"]')).toBeDisabled()

  // Dentro do limite: aceite.
  await page.fill('#reforco-necessidade', '40')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('40,00')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)
  expect(await reforcoNecessidade()).toBe(4000)

  // O servidor recusa uma edição que deixaria a categoria negativa.
  const mensagem = await page.evaluate(async (id) => {
    try {
      await window.__db!.atualizar('percentagens-plano', id, { reforco_necessidade: 1000 })
      return 'sem erro'
    } catch (e) {
      return (e as Error).message
    }
  }, idPerc)
  expect(mensagem).toBe('O reforço não pode ficar abaixo do que já foi gasto: o total da categoria ficaria negativo.')
  expect(await reforcoNecessidade()).toBe(4000)
})

test('os reforços de Necessidade e Lazer aparecem em /rendimentos', async ({ page }) => {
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
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
  })

  // Sem reforço: não há linha.
  await page.goto('/rendimentos')
  await expect(page.getByTestId('rendimento-reforco')).toHaveCount(0)

  await page.goto('/planos/reforcar')
  await page.fill('#reforco-necessidade', '50')
  await page.fill('#reforco-lazer', '25')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/planos$/)

  await page.goto('/rendimentos')
  const linha = page.getByTestId('rendimento-reforco')
  await expect(linha).toHaveCount(1)
  await expect(linha).toContainText('75,00')
  await expect(linha).toContainText('50,00')
  await expect(linha).toContainText('25,00')
  // Também na análise (Analisar > Rendimentos): coluna Reforço e Total por plano.
  await page.goto('/rendimentos/analise')
  const tabela = page.locator('.tabela')
  await expect(tabela.locator('thead')).toContainText('Reforço')
  await expect(tabela.locator('tbody tr')).toHaveCount(1)
  await expect(tabela.locator('tbody tr')).toContainText('75,00')
  await expect(tabela.locator('tfoot')).toContainText('75,00')
})
