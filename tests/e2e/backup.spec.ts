import { expect, test } from '@playwright/test'

test.describe('Backup / reset locais (Fase 3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('exportar, restaurar e apagar via worker', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // Cria uma conta e exporta.
    const exportado = await page.evaluate(async () => {
      const db = window.__db!
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Original',
      })
      const bytes = await db.exportar()
      return Array.from(bytes) // serializável
    })

    expect(exportado.length).toBeGreaterThan(16)

    // Restaura o backup exportado.
    const restaurado = await page.evaluate(async (bytesArray) => {
      const db = window.__db!
      return await db.restaurar(new Uint8Array(bytesArray))
    }, exportado)

    expect(restaurado.contas).toBe(1)

    // Apaga a base de dados.
    const aposApagar = await page.evaluate(async () => {
      const db = window.__db!
      await db.apagar()
      return (await db.listar('contas')).length
    })

    expect(aposApagar).toBe(0)
  })

  test('restaurar rejeita ficheiro inválido', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const mensagem = await page.evaluate(async () => {
      const db = window.__db!
      try {
        await db.restaurar(new Uint8Array([1, 2, 3, 4, 5]))
        return 'sem erro'
      } catch (e) {
        return (e as Error).message
      }
    })

    expect(mensagem).toBe('O ficheiro não é uma base de dados SQLite válida.')
  })
})
