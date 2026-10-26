import { expect, test } from '@playwright/test'

test('sincroniza dados entre dois dispositivos (P2P)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  // O código do dispositivo A (partilhado com B) — espera o registo assíncrono.
  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  // B emparelha com A.
  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('text=Estás emparelhado')).toBeVisible({ timeout: 15_000 })

  // A recarrega para ver o emparelhamento (o estado não é empurrado em tempo real).
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('text=Estás emparelhado')).toBeVisible({ timeout: 15_000 })

  // A cria uma conta (gera um evento de sincronização).
  await pageA.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Conta Sincronizada',
    })
  })

  // B ainda não tem a conta (BDs separadas).
  expect(await pageB.evaluate(async () => (await window.__db!.listar('contas')).length)).toBe(0)

  // Ambos sincronizam.
  await pageA.click('button:has-text("Sincronizar")')
  await pageB.click('button:has-text("Sincronizar")')

  // Espera a ligação P2P em ambos.
  await expect(pageA.locator('span.badge', { hasText: 'Ligado' })).toBeVisible({ timeout: 30_000 })
  await expect(pageB.locator('span.badge', { hasText: 'Ligado' })).toBeVisible({ timeout: 30_000 })

  // Espera a fusão: B passa a ter a conta criada por A.
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  const contasB = await pageB.evaluate(async () => window.__db!.listar('contas'))
  expect(contasB[0].nome).toBe('Conta Sincronizada')

  await ctxA.close()
  await ctxB.close()
})
