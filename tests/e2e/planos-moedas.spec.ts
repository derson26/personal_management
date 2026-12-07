import { expect, test } from './ajudantes'

test('dois planos no mesmo mês em moedas diferentes, com seletor de moeda', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const eur = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 0,
      nome: 'Conta EUR',
    })
    const usd = await db.criar('contas', {
      moeda: 'Dólar dos Estados Unidos',
      sigla_da_moeda: 'USD',
      tipo_de_conta: 'Ordem',
      iban_id: 'US01',
      valor: 0,
      nome: 'Conta USD',
    })
    for (const [moeda, sigla] of [
      ['Euro', 'EUR'],
      ['Dólar dos Estados Unidos', 'USD'],
    ]) {
      await db.criar('planos', { mes_ano: '11-2026', moeda, sigla_da_moeda: sigla })
      await db.criar('percentagens-plano', {
        mes_ano: '11-2026',
        sigla_da_moeda: sigla,
        percentagem_necessidade: 50,
        percentagem_lazer: 30,
        percentagem_poupanca: 20,
      })
    }
    // Cada rendimento entra no plano da moeda da sua conta.
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: eur.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário EUR',
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: usd.id_conta,
      moeda: 'Dólar dos Estados Unidos',
      sigla_da_moeda: 'USD',
      tipo_de_rendimento: 'Salario',
      valor: 200000,
      descricao: 'Salário USD',
    })
  })

  // /planos: os dois planos de Novembro existem; o seletor mostra um de cada vez.
  await page.goto('/planos')
  const seletor = page.getByTestId('seletor-moeda')
  await expect(seletor).toBeVisible()
  await seletor.getByRole('button', { name: 'EUR' }).click()
  await expect(page.getByTestId('plano')).toHaveCount(1)
  await expect(page.getByTestId('plano')).toContainText('EUR')
  await expect(page.getByTestId('plano')).toContainText('500,00') // Necessidades 50 % de 1000 €
  await seletor.getByRole('button', { name: 'USD' }).click()
  await expect(page.getByTestId('plano')).toHaveCount(1)
  await expect(page.getByTestId('plano')).toContainText('USD')
  await expect(page.getByTestId('plano')).toContainText('1000,00') // Necessidades 50 % de 2000 $
  // Ambos estão Ativos (um plano Ativo por moeda).
  await expect(page.getByTestId('plano')).toContainText('Ativo')

  // A escolha fica memorizada entre páginas: /rendimentos mostra só os de USD.
  await page.goto('/rendimentos')
  await expect(page.locator('li.item', { hasText: 'Salário USD' })).toBeVisible()
  await expect(page.locator('li.item', { hasText: 'Salário EUR' })).toHaveCount(0)

  // Gastos e rendimentos: o mês mostra os planos Ativos de todas as moedas; as
  // contas são as da moeda do plano escolhido.
  for (const [pagina, mes, conta] of [
    ['/gastos/inserir', '#gasto-mes', '#gasto-conta'],
    ['/rendimentos/inserir', '#rend-mes', '#rend-conta'],
  ]) {
    await page.goto(pagina!)
    const opcoes = page.locator(`${mes} option:not([disabled])`)
    await expect(opcoes).toHaveText(['Novembro 2026 (EUR)', 'Novembro 2026 (USD)'])
    await page.locator(mes!).selectOption('11-2026|USD')
    await expect(page.locator(`${conta} option:not([disabled])`)).toHaveCount(1)
    await expect(page.locator(`${conta} option:not([disabled])`)).toContainText('Conta USD')
    await page.locator(mes!).selectOption('11-2026|EUR')
    await expect(page.locator(`${conta} option:not([disabled])`)).toContainText('Conta EUR')
  }
})

test('plano numa moeda sem contas: o formulário avisa; o desafio dessa moeda começa a 0', async ({ page }) => {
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
      nome: 'Ordem EUR',
    })
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      valor: 500000,
      nome: 'Poupança EUR',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Dólar dos Estados Unidos', sigla_da_moeda: 'USD' })
    for (const [moeda, sigla, base] of [
      ['Euro', 'EUR', 500000],
      ['Dólar dos Estados Unidos', 'USD', 0],
    ] as const) {
      await db.criar('desafios', {
        moeda,
        sigla_da_moeda: sigla,
        percentagem: 10,
        data_inicio: '2026-11-01',
        data_fim: '2027-11-01',
        valor_base: base,
        duracao: 12,
        valor_retorno: base / 10,
        total_vencimento: base * 1.1,
      })
    }
  })

  // O plano em USD aparece no rendimento, mas não há contas em USD.
  await page.goto('/rendimentos/inserir')
  await page.locator('#rend-mes').selectOption('11-2026|USD')
  await expect(page.getByTestId('sem-conta-moeda')).toContainText('USD')
  await expect(page.getByRole('button', { name: /Guardar|Registar/ }).last()).toBeDisabled()

  // Desafio: em USD a poupança é 0 (a de EUR não passa para USD).
  await page.goto('/desafios')
  const seletor = page.getByTestId('seletor-moeda')
  await seletor.getByRole('button', { name: 'USD' }).click()
  await expect(page.getByRole('heading', { name: /USD/ })).toBeVisible()
  await expect(page.getByTestId('desafio-liquido')).toHaveText(/0,00/)
  await expect(page.getByText('5000,00')).toHaveCount(0)
  await seletor.getByRole('button', { name: 'EUR' }).click()
  await expect(page.getByTestId('desafio-liquido')).toContainText('5000,00')
})

test('criar pelo formulário um plano noutra moeda para um mês que já tem plano', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 0,
      nome: 'Conta EUR',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  const criarUsd = async () => {
    await page.goto('/planos/inserir')
    const moeda = page.locator('#plano-moeda')
    const valorUsd = await moeda.locator('option', { hasText: '(USD)' }).first().getAttribute('value')
    await moeda.selectOption(valorUsd!)
    await page.locator('#plano-mes').fill('2026-11')
    await page.getByRole('button', { name: 'Criar plano' }).click()
  }

  await criarUsd()
  await expect(page).toHaveURL(/\/planos$/)
  const planos = await page.evaluate(async () =>
    (await window.__db!.listar('planos')).map((p) => `${p.id_plano} ${p.estado}`).sort(),
  )
  expect(planos).toEqual(['11-2026|EUR Ativo', '11-2026|USD Ativo'])
  // A página passa a mostrar a moeda do plano novo.
  await expect(page.getByTestId('plano')).toContainText('USD')

  // O mesmo mês na mesma moeda não pode repetir: o mês mínimo do novo plano em
  // USD passa a ser Dezembro (o browser não deixa enviar Novembro).
  await criarUsd()
  await expect(page.locator('#plano-mes')).toHaveAttribute('min', '2026-12')
  await expect(page).toHaveURL(/\/planos\/inserir/)
  const depois = await page.evaluate(async () => (await window.__db!.listar('planos')).length)
  expect(depois).toBe(2)
})
