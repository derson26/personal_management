import { test as base, expect, type Page } from '@playwright/test'

let contador = 0

/** Email único por teste (as contas ficam na base de desenvolvimento). */
export function emailUnico(prefixo = 'teste'): string {
  contador += 1
  return `${prefixo}-${Date.now()}-${process.pid}-${contador}@teste.pt`
}

/**
 * Cria uma conta nova e inicia sessão no contexto da página (o cookie fica no
 * browser), abre a app e espera que a fotografia do espaço esteja carregada.
 */
export async function novaConta(page: Page, nome = 'Teste', email = emailUnico()): Promise<string> {
  const resposta = await page.request.post('/api/conta/registar', {
    data: { email, password: 'password-de-teste', nome, dispositivo: 'Playwright' },
  })
  expect(resposta.ok(), await resposta.text()).toBe(true)
  await page.goto('/')
  await esperarDados(page)
  return email
}

/** Espera que a app tenha a fotografia do espaço aberta (leituras prontas). */
export async function esperarDados(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean(window.__db) && window.__db!.obterVersaoLocal() >= 0, null, {
    timeout: 30_000,
  })
}

/**
 * `test` com sessão iniciada: antes de cada teste cria uma conta nova (com o
 * seu espaço vazio) no contexto da página.
 */
export const test = base.extend<{ conta: string }>({
  conta: [
    async ({ page }, use) => {
      await use(await novaConta(page))
    },
    { auto: true },
  ],
})

export { expect }
