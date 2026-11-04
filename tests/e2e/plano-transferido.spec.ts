import { expect, test } from './ajudantes'

test('a sobra de Necessidade + Lazer passa para o plano seguinte como rendimento transferido', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  await page.evaluate(async () => {
    const db = window.__db!
    const conta = await db.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      nome: 'Ordem',
    })
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '10-2026',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    // 200 € → Necessidade 100 €, Lazer 60 €, Poupança 40 €.
    await db.criar('rendimentos', {
      mes_ano: '10-2026',
      id_conta: conta.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 20000,
      descricao: 'Salário',
    })
    // Gasta 60 € em Necessidade → sobra 40 € + 60 € de Lazer = 100 €.
    await db.criar('gastos', {
      mes_ano: '10-2026',
      id_conta: conta.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Alimentação',
      valor: 6000,
      descricao: 'Supermercado',
    })
  })

  // Sem plano novo: a sobra fica pendente, com 0 %.
  await page.goto('/rendimentos')
  const pendente = page.getByTestId('rendimento-pendente')
  await expect(pendente).toContainText('100,00')
  await expect(pendente.locator('.subdivisao__valor').first()).toContainText('0,00')

  // Plano novo 50/10/40: os 100 € dão 50 €, 10 € e 40 €.
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026',
      percentagem_necessidade: 50,
      percentagem_lazer: 10,
      percentagem_poupanca: 40,
    })
  })
  await page.reload()
  await page.waitForLoadState('networkidle')

  const transferido = page.getByTestId('rendimento-transferido')
  await expect(transferido).toHaveCount(1)
  await expect(transferido).toContainText('100,00')
  const valores = transferido.locator('.subdivisao__valor')
  await expect(valores.nth(0)).toContainText('50,00')
  await expect(valores.nth(1)).toContainText('10,00')
  await expect(valores.nth(2)).toContainText('40,00')
  // Agora a sobra pendente é a do plano novo: N 50 € + L 10 € = 60 €.
  await expect(page.getByTestId('rendimento-pendente')).toContainText('60,00')

  await page.goto('/planos')
  await expect(page.getByText('Rendimento transferido do plano anterior').first()).toBeVisible()
})
