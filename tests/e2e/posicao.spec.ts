import { expect, test } from './ajudantes'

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
