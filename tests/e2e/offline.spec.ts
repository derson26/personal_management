import { expect, test } from '@playwright/test'

test('bloqueia a escrita quando emparelhado e sem internet', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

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

  // Recarrega A para o emparelhamento ficar ativo (emparelhado = true).
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('text=Estás emparelhado')).toBeVisible({ timeout: 15_000 })

  // Simula ficar sem internet.
  await pageA.evaluate(() => window.dispatchEvent(new Event('offline')))

  // O aviso de só-leitura deve aparecer.
  await expect(pageA.locator('.aviso-offline')).toBeVisible()

  // A escrita deve falhar.
  const erro = await pageA.evaluate(async () => {
    try {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta Bloqueada',
      })
      return ''
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(erro).toContain('só-leitura')

  await ctxA.close()
  await ctxB.close()
})
