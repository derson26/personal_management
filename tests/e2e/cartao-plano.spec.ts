import { expect, test } from './ajudantes'

test('o cartão do plano é igual no Painel e em Finanças › Plano, que só acrescenta os botões', async ({ page }) => {
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    for (const [mes, valor] of [['11-2026', 100000], ['12-2026', 120000]] as const) {
      await db.criar('planos', { mes_ano: mes, ...base })
      await db.criar('percentagens-plano', {
        mes_ano: mes, sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
      })
      await db.criar('rendimentos', {
        mes_ano: mes, id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor, descricao: 'Salário',
      })
    }
  })

  // O texto e a largura do cartão, sem a zona dos botões da página.
  const ler = (indice: number) =>
    page.getByTestId('cartao-plano').nth(indice).evaluate((cartao) => {
      const largura = Math.round(cartao.getBoundingClientRect().width)
      const copia = cartao.cloneNode(true) as HTMLElement
      copia.querySelector('[data-testid="cartao-plano-acoes"]')?.remove()
      return { largura, texto: copia.textContent!.replace(/\s+/g, ' ').trim() }
    })

  await page.goto('/')
  await page.selectOption('#p-modo', 'Plano')
  const noPainel: Record<string, Awaited<ReturnType<typeof ler>>> = {}
  for (const mes of ['11-2026', '12-2026']) {
    await page.selectOption('#p-plano', `${mes}|EUR`)
    await expect(page.getByTestId('cartao-plano')).toContainText(mes === '11-2026' ? 'Novembro' : 'Dezembro')
    await expect(page.getByTestId('cartao-plano-acoes')).toHaveCount(0)
    noPainel[mes] = await ler(0)
  }
  expect(noPainel['12-2026']!.texto).toContain('Rendimento transferido do plano anterior')

  await page.goto('/planos')
  await expect(page.getByTestId('cartao-plano')).toHaveCount(2)
  for (const [mes, nome] of [['11-2026', 'Novembro'], ['12-2026', 'Dezembro']] as const) {
    const textos = await page.getByTestId('cartao-plano').allInnerTexts()
    const indice = textos.findIndex((texto) => texto.includes(nome))
    expect(await ler(indice)).toEqual(noPainel[mes])
  }

  // Botões: todos no plano Ativo; só a Análise nos outros.
  const ativo = page.getByTestId('plano').filter({ hasText: 'Dezembro' }).getByTestId('cartao-plano-acoes')
  await expect(ativo.getByRole('button')).toHaveText(['Editar percentagens', 'Reforçar', 'Análise', 'Apagar'])
  const outro = page.getByTestId('plano').filter({ hasText: 'Novembro' }).getByTestId('cartao-plano-acoes')
  await expect(outro.getByRole('button')).toHaveText(['Análise'])

  // O PDF de cada plano também está em Finanças › Plano.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('plano').filter({ hasText: 'Dezembro' }).getByTestId('pdf-descarregar').click(),
  ])
  expect(download.suggestedFilename()).toMatch(/analise-plano-.*\.pdf/)
})
