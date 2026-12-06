import { expect, test } from './ajudantes'

test('análise dos gastos: tabela larga faz scroll na horizontal sem sair da página', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, valor: 0, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('planos', { mes_ano: '11-2026', ...base })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    // Valores grandes para a tabela ficar mais larga do que o ecrã.
    await db.criar('rendimentos', {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      ...base,
      tipo_de_rendimento: 'Salario',
      valor: 99_999_999_900,
      descricao: 'Salário',
    })
    for (const [tipo, valor] of [
      ['Necessidade', 12_345_678_900],
      ['Lazer', 23_456_789_000],
      ['Poupanca', 11_111_111_100],
    ] as const) {
      await db.criar('gastos', {
        mes_ano: '11-2026',
        id_conta: conta.id_conta,
        ...base,
        tipo_de_gasto: tipo,
        subtipo: 'Outros',
        valor,
        descricao: tipo,
      })
    }
  })

  await page.goto('/gastos/analise')
  const caixa = page.getByTestId('gastos-por-plano').locator('.tabela-scroll')
  await expect(caixa.locator('tbody tr')).toHaveCount(1)
  const medidas = await page.evaluate(() => {
    const caixa = document.querySelector('[data-testid="gastos-por-plano"] .tabela-scroll') as HTMLElement
    const cartao = caixa.closest('.cartao') as HTMLElement
    return {
      pagina: document.documentElement.scrollWidth,
      ecra: window.innerWidth,
      caixaDireita: caixa.getBoundingClientRect().right,
      cartaoDireita: cartao.getBoundingClientRect().right,
      conteudo: caixa.scrollWidth,
      visivel: caixa.clientWidth,
    }
  })
  // A tabela fica dentro do cartão (não sai da margem) e a página não ganha
  // scroll horizontal: quem faz scroll é a tabela.
  expect(medidas.caixaDireita).toBeLessThanOrEqual(medidas.cartaoDireita)
  expect(medidas.pagina).toBeLessThanOrEqual(medidas.ecra)
  expect(medidas.conteudo).toBeGreaterThan(medidas.visivel)

  // Com o scroll chega-se à última coluna (Total).
  // (no painel a tabela fica por baixo dos indicadores)
  await caixa.scrollIntoViewIfNeeded()
  await caixa.evaluate((el) => el.scrollTo({ left: el.scrollWidth }))
  await expect(caixa.locator('thead th').last()).toBeInViewport()
})
