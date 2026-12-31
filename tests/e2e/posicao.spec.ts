import { expect, test, textoDoPdf } from './ajudantes'

test('registar ação: sem campo ticker e com o nome do ativo obrigatório', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT52',
      valor: 100000,
      nome: 'Corretora',
    })
    return conta.id_conta
  })

  await page.goto(`/contas/posicao-inserir?id_conta=${idConta}`)
  await expect(page.locator('#posicao-ticker')).toHaveCount(0)

  // Ordem: nome, tipo, indústria, quantidade e data de compra.
  const ids = ['#posicao-nome', '#posicao-tipo', '#posicao-industria', '#posicao-quantidade', '#posicao-data']
  const caixas = await Promise.all(ids.map(async (id) => (await page.locator(id).boundingBox())!))
  const largo = (page.viewportSize()?.width ?? 0) >= 480
  for (let i = 1; i < caixas.length; i++) {
    const [antes, atual] = [caixas[i - 1]!, caixas[i]!]
    if (largo && i % 2 === 1) {
      // Dois por linha: o segundo do par fica à direita, na mesma linha.
      expect(atual.y).toBeCloseTo(antes.y, 0)
      expect(atual.x).toBeGreaterThan(antes.x)
    } else {
      expect(atual.y).toBeGreaterThan(antes.y)
    }
  }

  // Sem nome do ativo: não grava.
  await page.fill('#posicao-industria', 'Tecnologia')
  await page.fill('#posicao-quantidade', '2')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Indica o nome do ativo')).toBeVisible()

  await page.fill('#posicao-nome', 'Apple Inc.')
  await page.locator('button[type="submit"]').click()
  await expect
    .poll(async () => page.evaluate(async () => window.__db!.listar('posicoes-investimento')))
    .toMatchObject([{ nome: 'Apple Inc.', ticker: 'Apple Inc.', industria: 'Tecnologia', quantidade: 2 }])
})

test('registar ação: fica no formulário para registar a seguinte', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT53',
      valor: 0,
      nome: 'Corretora',
    })
    return conta.id_conta
  })

  await page.goto(`/contas/posicao-inserir?id_conta=${idConta}`)
  await page.fill('#posicao-nome', 'Apple Inc.')
  await page.fill('#posicao-industria', 'Tecnologia')
  await page.fill('#posicao-quantidade', '2')
  await page.locator('button[type="submit"]').click()

  await expect(page.getByText('Ação «Apple Inc.» registada.')).toBeVisible()
  await expect(page).toHaveURL(/\/contas\/posicao-inserir/)
  await expect(page.locator('#posicao-nome')).toHaveValue('')
  await expect(page.locator('#posicao-conta')).toHaveValue(String(idConta))
})

test('ação: preço médio, PAQVH e estratégia (gravar, ver e editar)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT54',
      valor: 0,
      valor_investido: 150000,
      valor_atual: 172550,
      nome: 'Corretora',
    })
    return conta.id_conta
  })

  await page.goto(`/contas/posicao-inserir?id_conta=${idConta}`)
  await page.fill('#posicao-nome', 'Apple Inc.')
  await page.fill('#posicao-industria', 'Tecnologia')
  await page.fill('#posicao-quantidade', '10')
  // Vírgula (teclado do iPhone em português) ou ponto.
  await page.fill('#posicao-preco-medio', '150,25')
  await page.fill('#posicao-paqvh', '180.5')
  await page.fill('#posicao-preco-ultimo', '170,10')
  // Variação de preço: calculada (170,10 − 150,25 = 19,85; 13,21%) e não editável.
  const variacao = page.getByTestId('posicao-variacao-preco')
  await expect(variacao).toHaveJSProperty('readOnly', true)
  await expect(variacao).toHaveValue(/\+19,85.*\(\+13,21%\)/)
  await expect(variacao).toHaveClass(/saldo-conta__valor--positivo/)
  await page.fill('#posicao-preco-ultimo', '140')
  await expect(variacao).toHaveValue(/-10,25.*\(-6,82%\)/)
  await expect(variacao).toHaveClass(/saldo-conta__valor--negativo/)
  await page.fill('#posicao-preco-ultimo', '170,10')
  await page.selectOption('#posicao-estrategia', 'Acumular')
  await page.selectOption('#posicao-capitalizacao', 'Large Cap')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Apple Inc.» registada.')).toBeVisible()
  await expect(page.locator('#posicao-estrategia')).toHaveValue('')
  await expect(page.locator('#posicao-capitalizacao')).toHaveValue('')
  await expect
    .poll(async () => page.evaluate(async () => window.__db!.listar('posicoes-investimento')))
    .toMatchObject([{ nome: 'Apple Inc.', preco_medio: 15025, preco_venda_hoje: 18050, estrategia: 'Acumular', capitalizacao: 'Large Cap', preco_ultimo: 17010 }])

  await page.goto('/contas')
  const corretora = page.locator('li.item', { hasText: 'Corretora' }).first()
  await corretora.getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  await expect(page.getByTestId('acao-estrategia')).toContainText('Acumular')
  await expect(page.getByTestId('acao-capitalizacao')).toHaveText('Large Cap')
  // Última atualização: automática, na lista, no PDF, no Ver e ao editar.
  const dataHora = /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/
  await expect(page.getByTestId('acao-atualizado')).toHaveText(/Última atualização: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)
  await expect(page.getByTestId('acao-preco-ultimo-lista')).toContainText('170,10')
  await expect(page.getByTestId('acao-variacao-lista')).toContainText('+19,85')
  await expect(page.getByTestId('acao-variacao-lista')).toContainText('(+13,21%)')
  // PDF: a variação de cada ação e, no fim, a tabela «Carteira da conta»: Carteira
  // de Investimento, Valor Atual da Carteira e Variação numa linha e os valores na
  // linha de baixo (1725,50 − 1500,00 = +225,50; 15,03%).
  const pdf = await textoDoPdf(page, page.getByTestId('popup-acoes').getByTestId('pdf-descarregar'))
  expect(pdf).toContain('+19,85 \x80 (+13,21%)')
  expect(pdf).toContain('Carteira da conta')
  expect(pdf).toMatch(/Nome do ativo Última atualização Apple Inc\. \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)
  expect(pdf).toMatch(/Carteira de Investimento\s+Valor Atual da Carteira\s+Variação\s+1500,00 \x80\s+1725,50 \x80\s+\+225,50 \x80 \(\+15,03%\)/)
  expect(pdf).not.toContain('Totais do preço médio')
  expect(pdf).not.toMatch(/\? ?\+19,85/)
  await page.getByTestId('ver-acao').click()
  const detalhe = page.getByTestId('acao-detalhe')
  await expect(detalhe.getByTestId('acao-atualizado-detalhe')).toHaveText(dataHora)
  await expect(detalhe.getByTestId('acao-preco-medio')).toContainText('150,25')
  await expect(detalhe.getByTestId('acao-paqvh')).toContainText('180,50')
  await expect(detalhe.getByTestId('acao-preco-ultimo')).toContainText('170,10')
  await expect(detalhe.getByTestId('acao-variacao')).toContainText('+19,85')
  await expect(detalhe.getByTestId('acao-variacao')).toContainText('(+13,21%)')
  // (170,10 − 150,25) × 10 = 198,50
  await expect(detalhe.getByTestId('acao-resultado-atual')).toContainText('198,50')
  // (180,50 − 150,25) × 10 = 302,50
  await expect(detalhe.getByTestId('acao-resultado-potencial')).toContainText('302,50')
  await expect(detalhe.getByTestId('acao-estrategia-detalhe')).toContainText('Acumular')
  await expect(detalhe.getByTestId('acao-capitalizacao-detalhe')).toContainText('Large Cap')

  // Editar (no Ver) abre o popup de edição, sem sair de /contas.
  await detalhe.getByTestId('editar-acao-detalhe').click()
  const edicao = page.getByTestId('popup-editar-acao')
  await expect(edicao).toBeVisible()
  await expect(detalhe).toHaveCount(0)
  await expect(page.getByTestId('popup-acoes')).toHaveCount(0)
  await expect(page).toHaveURL(/\/contas$/)
  await expect(page.getByTestId('posicao-atualizado')).toContainText(dataHora)
  await expect(page.locator('#posicao-preco-medio')).toHaveValue('150,25')
  await expect(page.locator('#posicao-preco-ultimo')).toHaveValue('170,1')
  await expect(page.getByTestId('posicao-variacao-preco')).toHaveValue(/\+19,85/)
  await expect(page.locator('#posicao-estrategia')).toHaveValue('Acumular')
  await expect(page.locator('#posicao-capitalizacao')).toHaveValue('Large Cap')
  await page.selectOption('#posicao-estrategia', 'Manter')
  await page.selectOption('#posicao-capitalizacao', 'Small Cap')
  await edicao.locator('button[type="submit"]').click()
  // Ao guardar, o popup de edição fecha e volta o popup das ações.
  await expect(edicao).toHaveCount(0)
  await expect(page.getByTestId('popup-acoes')).toBeVisible()
  await expect(page.getByTestId('lista-acoes')).toBeVisible()
  await expect(page.getByTestId('acao-estrategia')).toContainText('Manter')
  await expect(page.getByTestId('acao-capitalizacao')).toHaveText('Small Cap')
  await expect
    .poll(async () => page.evaluate(async () => window.__db!.listar('posicoes-investimento')))
    .toMatchObject([{ preco_medio: 15025, preco_venda_hoje: 18050, estrategia: 'Manter', capitalizacao: 'Small Cap' }])
})

test('editar ação: Cancelar volta ao popup das ações sem gravar; a página posicao-inserir?id continua a funcionar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const ids = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'PT54', valor: 0, nome: 'Corretora',
    })
    const p = await window.__db!.criar('posicoes-investimento', {
      id_conta: conta.id_conta, tipo: 'Ação', ticker: 'Apple', nome: 'Apple', industria: 'Tecnologia', quantidade: 3,
    })
    return { conta: conta.id_conta as number, posicao: p.id_posicao as number }
  })

  await page.goto('/contas')
  await page.locator('li.item', { hasText: 'Corretora' }).first().getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  await page.getByTestId('editar-acao').click()
  const edicao = page.getByTestId('popup-editar-acao')
  await expect(page.locator('#posicao-nome')).toHaveValue('Apple')
  await page.fill('#posicao-nome', 'Outro nome')
  await edicao.getByRole('button', { name: 'Cancelar' }).click()
  await expect(edicao).toHaveCount(0)
  await expect(page.getByTestId('popup-acoes')).toBeVisible()
  await expect(page.getByTestId('acao')).toContainText('Apple')

  // Ligação direta à página de edição: ao guardar abre /contas com o popup das ações.
  await page.goto(`/contas/posicao-inserir?id=${ids.posicao}`)
  await expect(page.locator('#posicao-nome')).toHaveValue('Apple')
  await page.fill('#posicao-quantidade', '4')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/contas$/)
  await expect(page.getByTestId('popup-acoes')).toBeVisible()
  await expect(page.getByTestId('acao')).toContainText('4 un')
})

test('registar ação: botão «Ver ações desta conta» abre a lista de ações da conta', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT54',
      valor: 0,
      nome: 'Corretora Lista',
    })
    return conta.id_conta
  })

  // Nas duas páginas de registo: sem ações não há botão; depois de registar aparece.
  for (const [url, prefixo, n] of [
    [`/contas/posicao-inserir?id_conta=${idConta}`, 'posicao', 0],
    [`/contas/inserir?tipo=Investimento&id_conta=${idConta}`, 'acao', 1],
  ] as const) {
    await page.goto(url)
    await expect(page.locator(`#${prefixo}-nome`)).toBeVisible()
    if (n) await expect(page.getByTestId('ver-acoes-conta')).toContainText(`(${n})`)
    else await expect(page.getByTestId('ver-acoes-conta')).toHaveCount(0)
    await page.fill(`#${prefixo}-nome`, `Ativo ${prefixo}`)
    await page.fill(`#${prefixo}-industria`, 'Tecnologia')
    await page.fill(`#${prefixo}-quantidade`, '1')
    await page.locator('button[type="submit"]').click()
    await expect(page.getByText(`Ação «Ativo ${prefixo}» registada.`)).toBeVisible()
    await expect(page.getByTestId('ver-acoes-conta')).toContainText(`(${n + 1})`)
  }

  await page.getByTestId('ver-acoes-conta').click()
  await expect(page).toHaveURL(/\/contas/)
  const popup = page.getByTestId('popup-acoes')
  await expect(popup).toBeVisible()
  await expect(popup).toContainText('Corretora Lista')
  await expect(popup.getByTestId('total-acoes')).toContainText('2')
})

test('registar ação em Contas › Inserir: tem o campo ISIN e grava-o', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const conta = await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Investimento',
      iban_id: 'PT55',
      valor: 0,
      nome: 'Corretora ISIN',
    })
    return conta.id_conta
  })

  await page.goto(`/contas/inserir?tipo=Investimento&id_conta=${idConta}`)
  await page.fill('#acao-nome', 'Apple Inc.')
  await page.fill('#acao-industria', 'Tecnologia')
  await page.fill('#acao-quantidade', '3')
  await page.fill('#acao-isin', 'US0378331005')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Apple Inc.» registada.')).toBeVisible()
  // Limpa o ISIN para a ação seguinte.
  await expect(page.locator('#acao-isin')).toHaveValue('')
  await expect
    .poll(async () => page.evaluate(async () => window.__db!.listar('posicoes-investimento')))
    .toMatchObject([{ nome: 'Apple Inc.', isin: 'US0378331005', quantidade: 3 }])
})
