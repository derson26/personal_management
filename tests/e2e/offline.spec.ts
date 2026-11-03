import { expect, test } from '@playwright/test'
import { gerarConvite } from './ajudantes'

test('sem internet avisa mas continua a escrever localmente (offline-first)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  // B emparelha com A.
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  // Recarrega A para o emparelhamento ficar ativo (emparelhado = true).
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // Simula ficar sem internet.
  await pageA.evaluate(() => window.dispatchEvent(new Event('offline')))

  // O aviso de offline deve aparecer.
  await expect(pageA.locator('.aviso-offline')).toBeVisible()

  // A escrita vai para a réplica local (offline-first) e sincroniza mais tarde.
  const erro = await pageA.evaluate(async () => {
    try {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta Offline',
      })
      return ''
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(erro).toBe('')
  const contas = await pageA.evaluate(async () => window.__db!.listar('contas'))
  expect(contas.map((c) => c.nome)).toContain('Conta Offline')

  await ctxA.close()
  await ctxB.close()
})
