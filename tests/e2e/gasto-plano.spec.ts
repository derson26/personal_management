import { expect, test } from './ajudantes'

test('um gasto só passa com plano ativo e valor disponível; sem valor, pede reforço', async ({ page }) => {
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
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const perc = await db.criar('percentagens-plano', {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    return perc.id_percentagem_plano
  })

  // Plano a zero: o valor passa o disponível e aparece o reforço adicional (só
  // leitura), mas o popup só abre ao carregar em «Registar gasto».
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Lazer')
  await page.fill('#gasto-valor', '10')
  await expect(page.getByTestId('reforco-adicional')).toHaveValue(/10,00/)
  await expect(page.getByTestId('reforco-adicional')).toHaveAttribute('readonly', '')
  await page.locator('#gasto-descricao').focus()
  await page.waitForTimeout(1200)
  await expect(page.getByTestId('popup-reforco')).toHaveCount(0)
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('popup-reforco')).toBeVisible()
  await expect(page.getByTestId('popup-reforco-texto')).toContainText('10,00')
  // Recusar põe o valor a 0 e o campo desaparece.
  await page.getByTestId('reforco-recusar').click()
  await expect(page.getByTestId('popup-reforco')).toHaveCount(0)
  await expect(page.locator('#gasto-valor')).toHaveValue('0')
  await expect(page.getByTestId('reforco-adicional-campo')).toHaveCount(0)
  await expect(page.getByTestId('excede-plano')).toHaveCount(0)

  // Editar: fecha o popup sem mexer no valor e volta ao campo.
  await page.fill('#gasto-valor', '15')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('popup-reforco-texto')).toContainText('15,00')
  await page.getByTestId('reforco-editar').click()
  await expect(page.getByTestId('popup-reforco')).toHaveCount(0)
  await expect(page.locator('#gasto-valor')).toBeFocused()
  await expect(page.locator('#gasto-valor')).toHaveValue('15')

  // Sem fundo de maneio (Ordem com 1000 €) para um reforço de 1500 €: popup de fundos insuficientes.
  await page.fill('#gasto-valor', '1500')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('popup-sem-fundos')).toBeVisible()
  await expect(page.getByTestId('popup-sem-fundos-texto')).toContainText('1500,00')
  await expect(page.getByTestId('popup-sem-fundos-texto')).toContainText('1000,00')
  await expect(page.getByTestId('popup-reforco')).toHaveCount(0)
  await page.getByTestId('sem-fundos-fechar').click()
  await expect(page.getByTestId('popup-sem-fundos')).toHaveCount(0)
  expect(await page.evaluate(async () => (await window.__db!.listar('gastos')).length)).toBe(0)

  // O servidor aplica a mesma regra.
  const mensagem = await page.evaluate(async () => {
    const conta = (await window.__db!.listar('contas'))[0]!
    try {
      await window.__db!.criar('gastos', {
        mes_ano: '10-2026',
        id_conta: conta.id_conta,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Lazer',
        subtipo: 'Outros',
        valor: 1000,
        descricao: 'Cinema',
      })
      return 'sem erro'
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(mensagem).toBe('O gasto excede o valor disponível no plano. Faz um reforço do plano.')

  // Depois do reforço (20 € em Lazer), o gasto de 10 € passa.
  await page.evaluate(
    async (id) => window.__db!.atualizar('percentagens-plano', id, { reforco_lazer: 2000 }),
    idPerc,
  )
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Lazer')
  await page.fill('#gasto-valor', '10')
  await expect(page.getByTestId('disponivel-plano')).toContainText('20,00')
  await expect(page.getByTestId('excede-plano')).toHaveCount(0)
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/\/gastos$/)
  const total = await page.evaluate(async () => (await window.__db!.listar('gastos')).length)
  expect(total).toBe(1)
})

test('um gasto acima do disponível pede reforço adicional; aceitar grava o gasto e o reforço', async ({ page }) => {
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
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
      reforco_necessidade: 1000,
    })
  })

  // Necessidade com 10 € disponíveis e um gasto de 20 €: falta um reforço de 10 €.
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Necessidade')
  await page.fill('#gasto-descricao', 'Supermercado')
  await page.fill('#gasto-valor', '20')
  await expect(page.getByTestId('reforco-adicional')).toHaveValue(/10,00/)
  // «Registar gasto» abre o popup; «Aceitar e registar» regista o gasto.
  await page.getByRole('button', { name: 'Registar gasto' }).click()
  await expect(page.getByTestId('popup-reforco')).toBeVisible()
  await page.getByTestId('reforco-aceitar').click()
  await expect(page).toHaveURL(/\/gastos$/)

  const estado = await page.evaluate(async () => ({
    gastos: (await window.__db!.listar('gastos')).map((g) => g.valor),
    reforco: (await window.__db!.listar('percentagens-plano'))[0]!.reforco_necessidade,
    historico: (await window.__db!.listar('reforcos-plano')).map((r) => [r.categoria, r.valor]),
  }))
  expect(estado).toEqual({ gastos: [2000], reforco: 2000, historico: [['Necessidade', 1000]] })
})
