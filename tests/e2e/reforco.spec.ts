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
  // Fica na página: o reforço aparece logo no histórico do plano.
  await expect(page.getByTestId('reforcos-total')).toContainText('50,00')
  expect(await reforcoNecessidade()).toBe(5000)

  // 2.º reforço: +20 € soma-se ao anterior (70 €), não o substitui.
  await page.goto('/planos/reforcar')
  await expect(page.locator('#reforco-necessidade')).toHaveValue('0')
  await page.fill('#reforco-necessidade', '20')
  await expect(page.getByTestId('reforco-total-necessidade')).toContainText('70,00')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('reforcos-total')).toContainText('70,00')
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
  await expect(page.getByTestId('reforcos-total')).toContainText('40,00')
  expect(await reforcoNecessidade()).toBe(4000)
  // Histórico: +50, +20 e −30 (do mais recente para o mais antigo).
  const linhas = page.getByTestId('reforco-linha')
  await expect(linhas).toHaveCount(3)
  await expect(linhas.nth(0)).toContainText('30,00')
  await expect(linhas.nth(0)).toContainText('Redução')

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

test('os reforços aparecem em Reforçar plano (e já não em /rendimentos)', async ({ page }) => {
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

  await page.goto('/planos/reforcar')
  await expect(page.getByTestId('reforcos-historico')).toContainText('Este plano ainda não tem reforços.')
  await page.fill('#reforco-necessidade', '50')
  await page.fill('#reforco-lazer', '25')
  await page.click('button[type="submit"]')

  const historico = page.getByTestId('reforcos-historico')
  await expect(page.getByTestId('reforcos-total')).toContainText('75,00')
  await expect(historico.getByTestId('reforco-linha')).toHaveCount(2)
  await expect(page.getByTestId('reforcos-resumo')).toContainText('50,00')
  await expect(page.getByTestId('reforcos-resumo')).toContainText('25,00')
  await expect(historico.getByTestId('reforco-linha').first()).toContainText('Inserido por')

  // O select do plano deixa escolher outros planos: o histórico segue o plano
  // escolhido e só o plano Ativo pode ser reforçado.
  await page.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })
  await page.goto('/planos/reforcar')
  await expect(page.locator('#reforcar-plano option[value="10-2026|EUR"]')).toBeEnabled()
  await page.selectOption('#reforcar-plano', '10-2026|EUR')
  await expect(page.getByTestId('reforco-so-ativo')).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toBeDisabled()
  await expect(historico).toContainText('Este plano ainda não tem reforços.')
  await expect(historico.locator('select')).toHaveCount(0)
  await page.selectOption('#reforcar-plano', '11-2026|EUR')
  await expect(page.getByTestId('reforco-so-ativo')).toHaveCount(0)
  await expect(historico.getByTestId('reforco-linha')).toHaveCount(2)

  await page.goto('/rendimentos')
  await expect(page.getByTestId('rendimento-reforco')).toHaveCount(0)
  await expect(page.locator('#filtro-rend-tipo option')).toHaveText(['Todos', 'Salario', 'Por Categoria', 'Outros Rendimentos'])
  // Na análise (Rendimentos › Análise) o reforço continua a contar no total do plano.
  await page.goto('/rendimentos/analise')
  const tabela = page.getByTestId('rendimentos-por-plano').locator('.tabela')
  await expect(tabela.locator('thead')).toContainText('Reforço')
  await expect(tabela.locator('tbody tr')).toHaveCount(1)
  await expect(tabela.locator('tbody tr')).toContainText('75,00')
})
