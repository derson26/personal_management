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
