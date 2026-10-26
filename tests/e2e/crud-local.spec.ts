import { expect, test } from '@playwright/test'

test.describe('CRUD local (Fase 1)', () => {
  test.beforeEach(async ({ page }) => {
    // Desbloqueia a sessão antes da middleware global para evitar o redirect /entrar.
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('cria, lista, atualiza e remove uma conta via worker', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const criada = await page.evaluate(async () =>
      window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta E2E',
      }),
    )
    const id = Number(criada.id_conta)
    expect(Number.isInteger(id) && id > 0).toBe(true)
    expect(criada.nome).toBe('Conta E2E')

    const listadas = await page.evaluate(async () => window.__db!.listar('contas'))
    expect(listadas).toHaveLength(1)

    const atualizada = await page.evaluate(
      async (chave) => window.__db!.atualizar('contas', chave, { nome: 'Renomeada' }),
      id,
    )
    expect(atualizada.nome).toBe('Renomeada')

    await page.evaluate(async (chave) => window.__db!.remover('contas', chave), id)
    const aposRemover = await page.evaluate(async () => window.__db!.listar('contas'))
    expect(aposRemover).toHaveLength(0)
  })

  test('persiste mutações no OPFS entre recarregamentos', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    await page.evaluate(async () =>
      window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        nome: 'Persistente',
      }),
    )

    await page.reload()
    await page.waitForLoadState('networkidle')

    const contas = await page.evaluate(async () => window.__db!.listar('contas'))
    expect(contas).toHaveLength(1)
    expect(contas[0].nome).toBe('Persistente')
  })

  test('erro de negócio legível (desafio duplicado por moeda)', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const mensagem = await page.evaluate(async () => {
      await window.__db!.criar('desafios', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        percentagem: 10,
        data_fim: '2027-10-24',
      })
      try {
        await window.__db!.criar('desafios', {
          moeda: 'Euro',
          sigla_da_moeda: 'EUR',
          percentagem: 12,
          data_fim: '2027-12-24',
        })
        return 'sem erro'
      } catch (e) {
        return (e as Error).message
      }
    })
    expect(mensagem).toBe('Já existe um desafio nesta moeda.')
  })
})
