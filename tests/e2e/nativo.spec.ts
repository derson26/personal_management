import { expect, test, type Page } from '@playwright/test'
import { emailUnico, esperarDados, novaConta, registarConta } from './ajudantes'

const ADMIN = { email: 'admin-e2e@teste.pt', password: 'password-de-teste', dispositivo: 'Playwright' }

/** Simula a ponte da app Android (`android/…/MainActivity.java`). */
async function comPonte(pagina: Page) {
  await pagina.addInitScript(() => {
    const w = window as unknown as { __fases: string[]; __atender: string | null; __ficheiros: unknown[][]; PMNativo: object }
    w.__fases = []
    w.__atender = null
    w.__ficheiros = []
    w.PMNativo = {
      avisosAutorizados: () => true,
      registar: () => setTimeout(() => window.dispatchEvent(new CustomEvent('pm-nativo', { detail: { tipo: 'registo', erro: 'indisponivel' } }))),
      pedidoAtender: () => {
        const id = w.__atender
        w.__atender = null
        return id
      },
      faseChamada: (f: string) => w.__fases.push(f),
      fecharAvisos: () => {},
      ficheiro: (...a: unknown[]) => w.__ficheiros.push(a),
    }
  })
}

test('app Android: atender e desligar no ecrã do telemóvel', async ({ browser }) => {
  const admin = await (await browser.newContext({ permissions: ['microphone'] })).newPage()
  const registo = await registarConta(admin, { email: ADMIN.email, nome: 'Admin' })
  if (!registo.ok()) expect((await admin.request.post('/api/conta/entrar', { data: ADMIN })).ok()).toBe(true)
  await admin.goto('/')
  await esperarDados(admin)
  const user = await (await browser.newContext({ permissions: ['microphone'] })).newPage()
  await comPonte(user)
  const email = emailUnico('nativo')
  await novaConta(user, 'Rui Costa', email)
  const contactos = (await (await admin.request.get('/api/mensagens/contactos')).json()) as { id: number; email: string }[]
  await admin.goto(`/mensagens?com=${contactos.find((c) => c.email === email)!.id}`)

  const resposta = admin.waitForResponse((r) => r.url().endsWith('/api/chamadas') && r.request().method() === 'POST')
  await admin.getByTestId('chamada-ligar').click()
  const { id } = (await (await resposta).json()) as { id: string }
  const cartao = user.getByTestId('chamada')
  await expect(cartao).toHaveAttribute('data-fase', 'a-receber', { timeout: 15_000 })
  await user.evaluate((valor) => {
    ;(window as unknown as { __atender: string }).__atender = valor
    window.dispatchEvent(new CustomEvent('pm-nativo', { detail: { tipo: 'abrir', caminho: '/mensagens' } }))
  }, id)
  await expect(cartao).toHaveAttribute('data-fase', 'em-curso', { timeout: 15_000 })
  await user.evaluate(() => window.dispatchEvent(new CustomEvent('pm-nativo', { detail: { tipo: 'desligar' } })))
  await expect(cartao).toHaveAttribute('data-fase', 'terminada')
  expect(await user.evaluate(() => (window as unknown as { __fases: string[] }).__fases)).toEqual(['a-receber', 'a-estabelecer', 'em-curso', 'terminada'])
  await expect(admin.getByTestId('chamada')).toHaveAttribute('data-fase', 'terminada', { timeout: 15_000 })
  await admin.context().close()
  await user.context().close()
})

test('a página Instalar abre sem sessão e mostra primeiro o dispositivo usado', async ({ browser }) => {
  for (const [userAgent, primeiro] of [
    ['Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36', 'android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1', 'iphone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', 'computador'],
  ] as const) {
    const pagina = await (await browser.newContext({ userAgent })).newPage()
    await pagina.goto('/informacao')
    await pagina.getByTestId('botao-instalar').click()
    await expect(pagina).toHaveURL(/\/instalar$/)
    await expect(pagina.locator('section.cartao').first()).toHaveAttribute('data-testid', `instalar-${primeiro}`)
    await expect(pagina.getByTestId(`instalar-${primeiro}`).getByTestId('instalar-este')).toBeVisible()
    // Sem APK publicado não há um link que não funciona.
    await expect(pagina.getByTestId('instalar-apk')).toHaveCount(0)
    await pagina.context().close()
  }
})
