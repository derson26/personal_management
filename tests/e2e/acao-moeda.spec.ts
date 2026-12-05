import { expect, test } from './ajudantes'

test('ação noutra moeda: taxa de câmbio manual ao registar e ao editar', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const idConta = await page.evaluate(async () => {
    const db = window.__db!
    const conta = await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'PT70', valor: 0, nome: 'Corretora',
    })
    // Ação antiga, na moeda da conta.
    await db.criar('posicoes-investimento', {
      id_conta: conta.id_conta, tipo: 'Ação', ticker: 'Antiga', nome: 'Antiga', industria: 'Banca', quantidade: 2,
      preco_medio: 1000,
    })
    return conta.id_conta
  })

  // Registar: por omissão a moeda é a da conta e não há taxa.
  await page.goto(`/contas/posicao-inserir?id_conta=${idConta}`)
  await expect(page.locator('#posicao-moeda')).toHaveValue('EUR')
  await expect(page.getByTestId('posicao-cambio')).toHaveCount(0)

  await page.fill('#posicao-nome', 'Apple Inc.')
  await page.fill('#posicao-industria', 'Tecnologia')
  await page.fill('#posicao-quantidade', '10')
  await page.selectOption('#posicao-moeda', 'USD')
  await expect(page.getByTestId('posicao-cambio')).toContainText('1 USD = ? EUR')
  await page.fill('#posicao-preco-medio', '150')
  await page.fill('#posicao-paqvh', '200')
  // Sem taxa não deixa guardar.
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Indica a taxa de câmbio (quanto vale 1 USD em EUR).')).toBeVisible()
  // Conversão reativa.
  await page.fill('#posicao-taxa-cambio', '0,9')
  await expect(page.getByTestId('posicao-conversao')).toContainText('135,00')
  await expect(page.getByTestId('posicao-conversao')).toContainText('180,00')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Apple Inc.» registada.')).toBeVisible()
  await expect
    .poll(async () =>
      page.evaluate(async () => (await window.__db!.listar('posicoes-investimento')).find((p) => p.nome === 'Apple Inc.')),
    )
    .toMatchObject({ sigla_da_moeda: 'USD', taxa_cambio: 0.9, preco_medio: 15000, preco_venda_hoje: 20000 })

  // Lista e detalhe mostram a moeda, a taxa e o convertido.
  await page.goto('/contas')
  await page.locator('li.item', { hasText: 'Corretora' }).first().getByRole('button', { name: /Ações/ }).first().click()
  await page.getByTestId('menu-acoes-conta').getByTestId('ver-acoes').click()
  const apple = page.getByTestId('acao').filter({ hasText: 'Apple Inc.' })
  await expect(apple.getByTestId('acao-moeda')).toHaveText('USD')
  await expect(apple.getByTestId('acao-cambio')).toContainText('1 USD = 0,9 EUR')
  await expect(apple.getByTestId('acao-estrategia')).toContainText('135,00')
  await apple.getByTestId('ver-acao').click()
  const detalhe = page.getByTestId('acao-detalhe')
  await expect(detalhe.getByTestId('acao-moeda-detalhe')).toHaveText('USD')
  // (200 − 150) × 10 = 500 USD ≈ 450 EUR
  await expect(detalhe.getByTestId('acao-resultado-potencial')).toContainText('450,00')
  await detalhe.getByRole('button', { name: 'Fechar' }).click()

  // Editar a ação antiga: mudar a moeda faz aparecer a taxa.
  const antiga = page.getByTestId('acao').filter({ hasText: 'Antiga' })
  await expect(antiga.getByTestId('acao-moeda')).toHaveCount(0)
  // Editar abre o popup de edição (o das ações fecha) e, ao guardar, volta ao das ações.
  await antiga.getByTestId('editar-acao').click()
  await expect(page.getByTestId('popup-editar-acao')).toBeVisible()
  await expect(page.getByTestId('popup-acoes')).toHaveCount(0)
  await expect(page.locator('#posicao-moeda')).toHaveValue('EUR')
  await expect(page.getByTestId('posicao-cambio')).toHaveCount(0)
  await page.selectOption('#posicao-moeda', 'USD')
  await expect(page.getByTestId('posicao-cambio')).toBeVisible()
  await page.fill('#posicao-taxa-cambio', '0.95')
  await page.getByTestId('popup-editar-acao').locator('button[type="submit"]').click()
  await expect(page.getByTestId('popup-editar-acao')).toHaveCount(0)
  await expect(page.getByTestId('popup-acoes')).toBeVisible()
  await expect(page).toHaveURL(/\/contas$/)
  await expect(page.getByTestId('acao').filter({ hasText: 'Antiga' }).getByTestId('acao-cambio')).toContainText(
    '1 USD = 0,95 EUR',
  )
})
