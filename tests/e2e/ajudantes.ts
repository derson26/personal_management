import { test as base, expect, type Locator, type Page } from '@playwright/test'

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

/**
 * Carrega no botão, espera pelo PDF descarregado e devolve o texto dele (streams
 * descomprimidos; o pdf-lib grava cada linha de texto em hexadecimal).
 */
export async function textoDoPdf(page: Page, botao: Locator): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), botao.click()])
  const { readFile } = await import('node:fs/promises')
  const { inflateSync } = await import('node:zlib')
  const bytes = await readFile((await download.path())!)
  const bruto = bytes.toString('latin1')
  const conteudos: string[] = []
  for (const m of bruto.matchAll(/stream\r?\n/g)) {
    const inicio = m.index! + m[0].length
    const fim = bruto.indexOf('endstream', inicio)
    try {
      conteudos.push(inflateSync(bytes.subarray(inicio, fim)).toString('latin1'))
    } catch {
      conteudos.push(bruto.slice(inicio, fim))
    }
  }
  return conteudos
    .flatMap((c) => [...c.matchAll(/<([0-9A-Fa-f]+)> Tj/g)].map((x) => Buffer.from(x[1]!, 'hex').toString('latin1')))
    .join(' ')
}
