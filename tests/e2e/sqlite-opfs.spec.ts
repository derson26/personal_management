import { expect, test } from '@playwright/test'

test.describe('SQLite WASM + OPFS (Fase 0)', () => {
  test.beforeEach(async ({ page }) => {
    // Desbloqueia a sessão antes da middleware global para evitar o redirect /entrar.
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('worker inicializa a BD e aplica o schema', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const tabelas = await page.evaluate(async () => {
      const linhas = await window.__db!.consultar(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      return (linhas as { name: string }[]).map((linha) => linha.name)
    })

    expect(tabelas).toContain('Conta')
    expect(tabelas).toContain('Movimento')
    expect(tabelas).toContain('Desafio')
  })

  test('persiste no OPFS entre recarregamentos', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    await page.evaluate(async () => {
      await window.__db!.executar(
        'INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES (?, ?, ?, ?, ?, ?)',
        ['Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Conta Persistente'],
      )
      await window.__db!.salvar()
    })

    await page.reload()
    await page.waitForLoadState('networkidle')

    const contas = await page.evaluate(async () => {
      return await window.__db!.consultar('SELECT nome FROM Conta')
    })

    expect(contas).toHaveLength(1)
    expect((contas[0] as { nome: string }).nome).toBe('Conta Persistente')
  })
})
