import { expect, test } from '@playwright/test'

test.describe('Operações financeiras locais (Fase 2)', () => {
  test.beforeEach(async ({ page }) => {
    // Desbloqueia a sessão antes da middleware global para evitar o redirect /entrar.
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('investir e transferir via worker', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const resultado = await page.evaluate(async () => {
      const db = window.__db!
      const corretora = await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Investimento',
        iban_id: 'PT51',
        valor: 100000,
        nome: 'Corretora',
      })
      const ordem = await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 50000,
        nome: 'Ordem',
      })

      await db.investir({ id_conta: corretora.id_conta, valor: 30000, data: '2026-10-01' })

      await db.transferencia({
        id_conta_origem: ordem.id_conta,
        id_conta_destino: corretora.id_conta,
        data: '2026-10-01',
        valor: 10000,
      })

      const contas = await db.listar('contas')
      const porId = (id: number) => contas.find((c) => c.id_conta === id)
      return {
        corretoraValor: porId(corretora.id_conta).valor,
        corretoraInvestido: porId(corretora.id_conta).valor_investido,
        ordemValor: porId(ordem.id_conta).valor,
      }
    })

    expect(resultado.corretoraValor).toBe(80000) // 100000 - 30000 + 10000
    expect(resultado.corretoraInvestido).toBe(30000)
    expect(resultado.ordemValor).toBe(40000) // 50000 - 10000
  })

  test('erro legível ao investir sem saldo líquido', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const mensagem = await page.evaluate(async () => {
      const db = window.__db!
      const corretora = await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Investimento',
        iban_id: 'PT51',
        valor: 100,
        nome: 'Corretora',
      })
      try {
        await db.investir({ id_conta: corretora.id_conta, valor: 200, data: '2026-10-01' })
        return 'sem erro'
      } catch (e) {
        return (e as Error).message
      }
    })

    expect(mensagem).toBe('Valor líquido insuficiente.')
  })
})
