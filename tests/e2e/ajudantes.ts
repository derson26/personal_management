import { expect, type Page } from '@playwright/test'

/**
 * Gera um código de emparelhamento (convite de uso único) na página `/conexao`
 * do dispositivo anfitrião e devolve-o, para outro dispositivo o introduzir.
 */
export async function gerarConvite(page: Page): Promise<string> {
  // Espera o registo assíncrono do dispositivo (o ID aparece no primeiro cartão).
  await expect(page.locator('.codigo-conexao').first()).toHaveText(/^[A-Z2-9]{6}$/, { timeout: 15_000 })
  const convite = page.locator('.codigo-convite')
  // Cada convite é de uso único: espera que apareça um código diferente do anterior.
  const anterior = (await convite.count()) ? (await convite.textContent())!.trim() : ''
  await page.click('#gerar-convite')
  let codigo = ''
  await expect
    .poll(async () => (codigo = ((await convite.count()) ? (await convite.textContent())! : '').trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{8}$/)
  await expect.poll(async () => (codigo = (await convite.textContent())!.trim())).not.toBe(anterior)
  return codigo
}

/** Gera a chave de sincronização no dispositivo (na página `/conexao`). */
export async function gerarChaveSync(page: Page): Promise<void> {
  await page.click('button:has-text("Gerar chave")')
  await expect(page.locator('.codigo-chave-sync')).toHaveText(/^[0-9a-f]{64}$/, { timeout: 15_000 })
}

/**
 * Espera que o dispositivo receba a chave de sincronização partilhada
 * automaticamente pelo par (cifrada com a sua chave pública, via servidor).
 */
export async function esperarChaveSync(page: Page): Promise<void> {
  await expect(page.locator('.codigo-chave-sync')).toHaveText(/^[0-9a-f]{64}$/, { timeout: 30_000 })
}
