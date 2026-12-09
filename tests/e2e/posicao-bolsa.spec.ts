import { expect, test, textoDoPdf } from './ajudantes'

test('ação: país e bolsa de negociação (nome e código), opcionais — gravar, ver, PDF e editar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idPoupanca = await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 0 })
    const poupanca = await db.criar('contas', {
      ...base, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Investimento', id_conta_mae: ordem.id_conta,
      iban_id: 'PT51', nome: 'Poupança Invest', valor: 0, valor_investido: 10000,
    })
    return poupanca.id_conta
  })

  // Conta Poupança Investimento: os três campos são opcionais (sem eles também grava).
  await page.goto(`/contas/posicao-inserir?id_conta=${idPoupanca}`)
  await page.fill('#posicao-nome', 'Sem Bolsa')
  await page.fill('#posicao-industria', 'Energia')
  await page.fill('#posicao-quantidade', '1')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Sem Bolsa» registada.')).toBeVisible()

  await page.fill('#posicao-nome', 'Apple Inc.')
  await page.fill('#posicao-industria', 'Tecnologia')
  await page.fill('#posicao-quantidade', '5')
  // Selects encadeados: sem país, a bolsa e o código estão desativados.
  await expect(page.locator('label[for="posicao-pais"]')).toHaveText('País da Cotação (opcional)')
  await expect(page.locator('#posicao-bolsa-nome')).toBeDisabled()
  await expect(page.locator('#posicao-bolsa-codigo')).toBeDisabled()
  // Um país com uma só bolsa e um só código escolhe-os sozinho.
  await page.selectOption('#posicao-pais', 'Portugal')
  await expect(page.locator('#posicao-bolsa-nome')).toHaveValue('Euronext Lisbon')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('XLIS')
  // Alemanha: uma bolsa com três códigos (Xetra, Frankfurt e Tradegate) — o código fica por escolher.
  await page.selectOption('#posicao-pais', 'Alemanha')
  await expect(page.locator('#posicao-bolsa-nome')).toHaveValue('Bolsa de Frankfurt (Deutsche Börse / Xetra)')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('')
  await expect(page.locator('#posicao-bolsa-codigo option')).toHaveText(['— Escolha o código —', 'XETR — Xetra', 'XFRA — Börse Frankfurt', 'XGAT — Tradegate'])
  // Estados Unidos: duas bolsas; o código segue a bolsa.
  await page.selectOption('#posicao-pais', 'Estados Unidos')
  await expect(page.locator('#posicao-bolsa-nome')).toHaveValue('')
  await expect(page.locator('#posicao-bolsa-codigo')).toBeDisabled()
  await expect(page.locator('#posicao-bolsa-nome option')).toHaveText(['— Escolha a bolsa —', 'NYSE (Nova Iorque)', 'NASDAQ'])
  await page.selectOption('#posicao-bolsa-nome', 'NYSE (Nova Iorque)')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('XNYS')
  await page.selectOption('#posicao-bolsa-nome', 'NASDAQ')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('XNAS')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Apple Inc.» registada.')).toBeVisible()
  // Limpa os campos para a ação seguinte.
  await expect(page.locator('#posicao-pais')).toHaveValue('')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('')

  const posicoes = await page.evaluate(() => window.__db!.listar('posicoes-investimento'))
  expect(posicoes.find((p) => p.nome === 'Apple Inc.')).toMatchObject({ pais: 'Estados Unidos', bolsa_nome: 'NASDAQ', bolsa_codigo: 'XNAS' })
  expect(posicoes.find((p) => p.nome === 'Sem Bolsa')).toMatchObject({ pais: null, bolsa_nome: null, bolsa_codigo: null })

  // Lista (popup das ações), pesquisa, Ver e PDF.
  await page.goto('/contas')
  await page.getByTestId('conta').filter({ hasText: 'Poupança Invest' }).getByRole('button', { name: /Ações/ }).click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  const popup = page.getByTestId('popup-acoes')
  await expect(popup.getByTestId('acao-bolsa')).toHaveCount(1)
  await expect(popup.getByTestId('acao-bolsa')).toHaveText('País: Estados Unidos · Bolsa: NASDAQ (XNAS)')
  await page.getByTestId('pesquisa-acoes').fill('xnas')
  await expect(popup.getByTestId('ver-acao')).toHaveCount(1)
  const pdf = await textoDoPdf(page, popup.getByTestId('pdf-descarregar'))
  for (const texto of ['País', 'Bolsa', 'Estados Unidos', 'NASDAQ', '(XNAS)']) expect(pdf).toContain(texto)

  await popup.getByTestId('ver-acao').click()
  const detalhe = page.getByTestId('acao-detalhe')
  await expect(detalhe.getByTestId('acao-pais')).toHaveText('Estados Unidos')
  await expect(detalhe.getByTestId('acao-bolsa-nome')).toHaveText('NASDAQ')
  await expect(detalhe.getByTestId('acao-bolsa-codigo')).toHaveText('XNAS')

  // Editar: os campos vêm preenchidos e podem ser mudados.
  await detalhe.getByTestId('editar-acao-detalhe').click()
  const edicao = page.getByTestId('popup-editar-acao')
  await expect(edicao.locator('#posicao-bolsa-nome')).toHaveValue('NASDAQ')
  await expect(edicao.locator('#posicao-pais')).toHaveValue('Estados Unidos')
  await expect(edicao.locator('#posicao-bolsa-codigo')).toHaveValue('XNAS')
  await edicao.locator('#posicao-bolsa-codigo').selectOption('')
  await edicao.locator('button[type="submit"]').click()
  await expect(edicao).toHaveCount(0)
  await page.getByTestId('pesquisa-acoes').fill('')
  await expect(page.getByTestId('acao-bolsa')).toHaveText('País: Estados Unidos · Bolsa: NASDAQ')
})

test('ação na conta de Investimento (formulário de Nova conta › Registar ação): país e bolsa', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'PT52', nome: 'Corretora', valor: 0, valor_investido: 10000,
    })
    return conta.id_conta
  })
  await page.goto(`/contas/inserir?tipo=Investimento&id_conta=${idConta}`)
  await page.fill('#acao-nome', 'EDP')
  await page.fill('#acao-industria', 'Energia')
  await page.fill('#acao-quantidade', '3')
  await page.selectOption('#acao-pais', 'Portugal')
  await expect(page.locator('#acao-bolsa-codigo')).toHaveValue('XLIS')
  await page.getByRole('button', { name: /Registar|Adicionar/ }).last().click()
  await expect(page.getByText('Ação «EDP» registada.')).toBeVisible()
  await expect
    .poll(async () => page.evaluate(() => window.__db!.listar('posicoes-investimento')))
    .toMatchObject([{ nome: 'EDP', pais: 'Portugal', bolsa_nome: 'Euronext Lisbon', bolsa_codigo: 'XLIS' }])
})

test('ação antiga com país/bolsa escritos à mão: os valores continuam nos selects ao editar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idPosicao = await page.evaluate(async () => {
    const db = window.__db!
    const conta = await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'PT53', nome: 'Corretora', valor: 0, valor_investido: 10000,
    })
    const posicao = await db.criar('posicoes-investimento', {
      id_conta: conta.id_conta, ticker: 'Antiga', nome: 'Antiga', tipo: 'Ação', industria: 'X', quantidade: 1,
      pais: 'EUA', bolsa_nome: 'Nasdaq GS', bolsa_codigo: 'NSQ',
    })
    return posicao.id_posicao
  })
  await page.goto(`/contas/posicao-inserir?id=${idPosicao}`)
  await expect(page.locator('#posicao-pais')).toHaveValue('EUA')
  await expect(page.locator('#posicao-bolsa-nome')).toHaveValue('Nasdaq GS')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('NSQ')
  // Trocar para um país da lista passa a usar as bolsas dele.
  await page.selectOption('#posicao-pais', 'Japão')
  await expect(page.locator('#posicao-bolsa-nome')).toHaveValue('Tokyo Stock Exchange (JPX)')
  await expect(page.locator('#posicao-bolsa-codigo')).toHaveValue('XTKS')
})
