import { expect, test } from './ajudantes'

test('desafio: data de início + anos dão a data de fim e a data de cada ano; mostra o valor líquido', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const ordem = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      nome: 'Ordem',
    })
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      valor: 100000,
      nome: 'Poupança',
    })
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT52',
      valor: 50000,
      valor_atual: 30000,
      nome: 'Corretora',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  await page.goto('/desafios')
  await page.fill('#desafio-pct-EUR', '10')
  await page.fill('#desafio-data-EUR', '2026-10-30')
  await page.fill('#simular-anos-EUR', '2')
  await expect(page.getByTestId('desafio-data-fim')).toContainText('30 Out 2028')
  await page.getByRole('button', { name: 'Criar simulação' }).click()

  // Valor atual = 1800 € (poupança + corretora); valor líquido = soma do disponível
  // de cada conta: 1000 € da Poupança Normal + 500 € de saldo líquido da corretora.
  await expect(page.getByTestId('desafio-liquido')).toContainText('1500,00')
  // Cada conta mostra o que está disponível de imediato e o que não está.
  const poupanca = page.getByTestId('desafio-conta').filter({ hasText: 'Poupança' })
  await expect(poupanca).toContainText('Valor disponível: 1000,00')
  await expect(poupanca).not.toContainText('Carteira de Investimento')
  const corretora = page.getByTestId('desafio-conta').filter({ hasText: 'Corretora' })
  // Na corretora, o saldo líquido está disponível e a carteira aparece em destaque.
  await expect(corretora).toContainText('Valor disponível: 500,00')
  await expect(corretora).toContainText('Carteira de Investimento: 300,00')
  await expect(corretora).not.toContainText('indisponível')
  const anos = page.getByTestId('desafio-ano')
  await expect(anos).toHaveCount(2)
  await expect(anos.nth(0)).toHaveText('Ano 1 - 30 Out 2027')
  await expect(anos.nth(1)).toHaveText('Ano 2 - 30 Out 2028')

  // Valor inicial = atual = 1800 €: o ano 1 (acumulado 1980 €) ainda não foi conseguido.
  await expect(page.getByTestId('objetivo-conseguido')).toHaveCount(0)
  await expect(page.getByTestId('objetivo-por-alcancar')).toHaveCount(2)
  // Card Variação: ano em curso (o 1) e a variação desde o início desse ano.
  await expect(page.getByTestId('desafio-variacao-rotulo')).toHaveText('Variação Ano 1 - 30 Out 2027')
  await expect(page.getByTestId('desafio-variacao')).toContainText('0,00')
  // No mesmo cartão: os juros do ano (1980 − 1800) e o que falta para os alcançar.
  await expect(page.getByTestId('desafio-juros-ano')).toContainText('180,00')
  await expect(page.getByTestId('desafio-falta')).toContainText('180,00')
  // Ordem: os anos (juros) antes das contas, que ficam no fim.
  const ordem = await page.evaluate(() => {
    const juros = document.querySelector('.juros')!
    const contas = document.querySelector('.contas-desafio')!
    return juros.compareDocumentPosition(contas) & Node.DOCUMENT_POSITION_FOLLOWING
  })
  expect(ordem).toBeTruthy()
  // Depósito de 300 € na Poupança: atual 2100 € ≥ 1980 € (ano 1), mas < 2178 € (ano 2).
  await page.evaluate(async () => {
    const db = window.__db!
    const poupanca = (await db.listar('contas')).find((c) => c.nome === 'Poupança')!
    await db.criar('movimentos', {
      id_conta: poupanca.id_conta,
      tipo_operacao: 'Depósito',
      data: '2026-11-07',
      descricao: 'Depósito',
      valor: 30000,
    })
  })
  // O ano 2 está em andamento: (2100 − 1980) / (2178 − 1980) ≈ 60% (bola verde e vermelha).
  await expect(page.getByTestId('objetivo-conseguido')).toHaveCount(1)
  await expect(page.getByTestId('objetivo-por-alcancar')).toHaveCount(0)
  await expect(page.locator('.juros__ano').first().getByTestId('objetivo-conseguido')).toBeVisible()
  const andamento = page.locator('.juros__ano').nth(1).getByTestId('objetivo-em-andamento')
  await expect(andamento).toBeVisible()
  await expect(andamento).toHaveAttribute('title', /60%/)
  // O ano 1 foi alcançado: o card passa ao ano 2 e a variação conta desde 1980 €.
  await expect(page.getByTestId('desafio-variacao-rotulo')).toHaveText('Variação Ano 2 - 30 Out 2028')
  await expect(page.getByTestId('desafio-variacao')).toContainText('120,00')
  // Juros do ano 2: 2178 − 1980 = 198 €; faltam 2178 − 2100 = 78 €.
  await expect(page.getByTestId('desafio-juros-ano')).toContainText('198,00')
  await expect(page.getByTestId('desafio-falta')).toContainText('78,00')

  // Levantar 200 € da Poupança (atual 1900 € < 1980 €): volta ao ano 1.
  await page.evaluate(async () => {
    const db = window.__db!
    const poupanca = (await db.listar('contas')).find((c) => c.nome === 'Poupança')!
    await db.criar('movimentos', {
      id_conta: poupanca.id_conta,
      tipo_operacao: 'Acerto',
      data: '2026-11-08',
      descricao: 'Acerto',
      valor: -20000,
    })
  })
  await expect(page.getByTestId('desafio-variacao-rotulo')).toHaveText('Variação Ano 1 - 30 Out 2027')
  await expect(page.getByTestId('desafio-variacao')).toContainText('100,00')
  await expect(page.getByTestId('desafio-falta')).toContainText('80,00')
  await expect(page.locator('.juros__ano').first().getByTestId('objetivo-em-andamento')).toBeVisible()
  await expect(page.locator('.juros__ano').nth(1).getByTestId('objetivo-por-alcancar')).toBeVisible()

  // Quase lá (1979 € de 1980 €, 99%): a bola continua verde e vermelha, com o
  // vermelho visível (verde limitado a 85% da bola); o title diz a % exata.
  await page.evaluate(async () => {
    const db = window.__db!
    const poupanca = (await db.listar('contas')).find((c) => c.nome === 'Poupança')!
    await db.criar('movimentos', {
      id_conta: poupanca.id_conta,
      tipo_operacao: 'Acerto',
      data: '2026-11-09',
      descricao: 'Acerto',
      valor: 7900,
    })
  })
  const quase = page.locator('.juros__ano').first().getByTestId('objetivo-em-andamento')
  await expect(quase).toHaveAttribute('title', /99%/)
  await expect(quase).toHaveAttribute('style', /85\.0%/)
  await expect(page.getByTestId('objetivo-conseguido')).toHaveCount(0)

  // Fica guardado: ao recarregar, mantém a data de início e os anos.
  await page.reload()
  await expect(page.locator('#desafio-data-EUR')).toHaveValue('2026-10-30')
  await expect(page.locator('#simular-anos-EUR')).toHaveValue('2')
  const guardado = await page.evaluate(async () => (await window.__db!.listar('desafios'))[0])
  expect(guardado).toMatchObject({ data_inicio: '2026-10-30', data_fim: '2028-10-30', duracao: 24 })
})

test('desafio: a percentagem de um ano cuja data já chegou deixa de poder ser editada', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const ordem = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      nome: 'Ordem',
    })
    await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT51',
      valor: 100000,
      nome: 'Poupança',
    })
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  // Início a 1 de janeiro de há dois anos: os anos 1 e 2 já chegaram; 3 e 4 ainda não.
  const inicio = `${new Date().getFullYear() - 2}-01-01`
  await page.goto('/desafios')
  await page.fill('#desafio-pct-EUR', '10')
  await page.fill('#desafio-data-EUR', inicio)
  await page.fill('#simular-anos-EUR', '4')
  await page.getByRole('button', { name: 'Criar simulação' }).click()

  const taxas = page.getByTestId('desafio-taxa')
  await expect(taxas).toHaveCount(4)
  await expect(taxas.nth(0)).toBeDisabled()
  await expect(taxas.nth(1)).toBeDisabled()
  await expect(taxas.nth(1)).toHaveAttribute('title', /Data atingida/)
  await expect(taxas.nth(2)).toBeEnabled()
  await expect(taxas.nth(3)).toBeEnabled()
})
