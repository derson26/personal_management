import { expect, test } from './ajudantes'

test('sem plano ativo: depósitos e transferências entre contas à Ordem passam; para a Poupança não', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const resultados = await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 0 }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    const outra = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT51', nome: 'Outra' })
    const poupanca = await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: conta.id_conta,
      iban_id: 'PT52',
      nome: 'Poupança',
    })
    const tentar = async (f: () => Promise<unknown>) => {
      try {
        await f()
        return 'aceite'
      } catch (e) {
        return (e as Error).message
      }
    }
    return [
      await tentar(() =>
        db.criar('movimentos', { id_conta: conta.id_conta, tipo_operacao: 'Depósito', data: '2026-10-01', valor: 10000 }),
      ),
      await tentar(() =>
        db.transferencia({ id_conta_origem: conta.id_conta, id_conta_destino: outra.id_conta, data: '2026-10-01', valor: 100 }),
      ),
      await tentar(() =>
        db.transferencia({ id_conta_origem: conta.id_conta, id_conta_destino: poupanca.id_conta, data: '2026-10-01', valor: 100 }),
      ),
    ]
  })
  expect(resultados).toEqual(['aceite', 'aceite', expect.stringContaining('plano ativo')])
})

test('Poupança do plano: Antes, Depois e Variação; rendimento mostra o banco', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 0 }
    const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'PT50 0001', nome: 'Banco Ordem' })
    const poupanca = await db.criar('contas', {
      ...base,
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT50 0002',
      nome: 'Poupança',
    })
    await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    // 1000 € → Poupança 200 €.
    await db.criar('rendimentos', {
      mes_ano: '10-2026',
      id_conta: ordem.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
    })
    // Ordem → Poupança 300 € (mais do que os 200 €): a Poupança fica a 0.
    await db.transferencia({
      id_conta_origem: ordem.id_conta,
      id_conta_destino: poupanca.id_conta,
      data: '2026-10-05',
      valor: 30000,
    })
    // Poupança → Ordem 50 €: reforço da Poupança.
    await db.transferencia({
      id_conta_origem: poupanca.id_conta,
      id_conta_destino: ordem.id_conta,
      data: '2026-10-06',
      valor: 5000,
    })
  })

  await page.goto('/planos')
  const poupanca = page.locator('.pct', { hasText: 'Poupança' }).first()
  // Sem Gasto, Transferido, Reforço nem Total na Poupança.
  await expect(poupanca.getByText('Gasto')).toHaveCount(0)
  await expect(poupanca.getByText('Transferido')).toHaveCount(0)
  await expect(poupanca.getByText('Total')).toHaveCount(0)
  // Primeira secção: a poupança atual (250 € em contas Poupança, sem investimento).
  await expect(poupanca.getByTestId('poupanca-atual')).toContainText('Poupança atual')
  await expect(poupanca.getByTestId('poupanca-atual-total')).toContainText('250,00')
  await expect(poupanca.getByTestId('poupanca-atual-contas')).toContainText('250,00')
  // Antes: fotografia ao criar o plano (a Poupança estava a 0 €).
  await expect(poupanca.getByTestId('poupanca-antes')).toContainText(/Antes · \d{2}\/\d{2}\/\d{4}/)
  await expect(poupanca.getByTestId('poupanca-antes')).toContainText('0,00')
  // Depois: 300 € entraram e 50 € saíram → 250 €.
  await expect(poupanca.getByTestId('poupanca-depois')).toContainText('250,00')
  // Variação a verde, com seta para cima.
  const variacao = poupanca.getByTestId('poupanca-variacao').locator('.pct__total-valor')
  await expect(variacao).toContainText('↑')
  await expect(variacao).toContainText('250,00')
  await expect(variacao).toHaveClass(/pct__valor--ok/)

  await page.goto('/rendimentos')
  await expect(page.getByTestId('rendimento-banco')).toContainText('Banco Ordem')
  await expect(page.getByTestId('rendimento-banco')).toContainText('PT50 0001')
})
