import { expect, test, type Browser, type Page } from '@playwright/test'
import { emailUnico, esperarDados, novaConta, registarConta } from './ajudantes'

/** Conta admin dos testes (PM_ADMIN_EMAILS no playwright.config.ts). */
const ADMIN = { email: 'admin-e2e@teste.pt', password: 'password-de-teste', dispositivo: 'Playwright' }

// Liga sempre o admin: a conta dele é partilhada pelos testes e não pode tocar nos outros.
async function abrirPagina(browser: Browser): Promise<Page> {
  const pagina = await (await browser.newContext({ permissions: ['microphone'] })).newPage()
  // Guarda a ligação WebRTC para o teste ver se chega som e conta as notas do toque ouvidas.
  await pagina.addInitScript(() => {
    const tocar = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (quando) {
      if (this.context.state === 'running') (window as unknown as { __notas: number }).__notas = ((window as unknown as { __notas?: number }).__notas ?? 0) + 1
      tocar.call(this, quando)
    }
    const Original = window.RTCPeerConnection
    window.RTCPeerConnection = class extends Original {
      constructor(c?: RTCConfiguration) {
        super(c)
        ;(window as unknown as { __pc: RTCPeerConnection }).__pc = this
      }
    }
  })
  return pagina
}

const somRecebido = (p: Page) =>
  p.evaluate(async () => {
    let energia = 0
    ;(await (window as unknown as { __pc: RTCPeerConnection }).__pc.getStats()).forEach((r) => {
      if (r.type === 'inbound-rtp') energia = r.totalAudioEnergy
    })
    return energia
  })
const notas = (p: Page) => p.evaluate(() => (window as unknown as { __notas?: number }).__notas ?? 0)
const fase = (p: Page, valor: string) => expect(p.getByTestId('chamada')).toHaveAttribute('data-fase', valor, { timeout: 15_000 })
const fotografar = async (p: Page, nome: string) => {
  if (process.env.CAPTURAS) await p.screenshot({ path: `${process.env.CAPTURAS}/${test.info().project.name}-${nome}.png` })
}

test('chamada de voz: tocar, atender, falar, silenciar e desligar; recusar e perder', async ({ browser }) => {
  const admin = await abrirPagina(browser)
  const registo = await registarConta(admin, { email: ADMIN.email, nome: 'Admin' })
  if (!registo.ok()) expect((await admin.request.post('/api/conta/entrar', { data: ADMIN })).ok()).toBe(true)
  await admin.goto('/')
  await esperarDados(admin)
  const user = await abrirPagina(browser)
  const email = emailUnico('chamada')
  await novaConta(user, 'Rui Costa', email)
  const contactos = (await (await admin.request.get('/api/mensagens/contactos')).json()) as { id: number; email: string }[]
  const idUser = contactos.find((c) => c.email === email)!.id
  await admin.goto(`/mensagens?com=${idUser}`)
  await user.goto('/contas')
  await user.waitForLoadState('networkidle')

  // Toca em qualquer página de quem recebe.
  await admin.getByTestId('chamada-ligar').click()
  await fase(admin, 'a-ligar')
  await fase(user, 'a-receber')
  await expect(user.getByTestId('chamada-nome')).toHaveText('Admin - Admin E2E')
  await expect(admin.getByTestId('chamada-estado')).toHaveText('A tocar…')
  // Quem ligou ouve logo o sinal. Quem recebe ainda não tocou na página: o browser não
  // deixa sair som, o cartão avisa e um toque no ecrã liga-o.
  await expect.poll(() => notas(admin), { timeout: 1500 }).toBeGreaterThan(0)
  await expect(user.getByTestId('chamada-sem-som')).toBeVisible()
  await user.getByTestId('chamada-nome').click()
  await expect.poll(() => notas(user), { timeout: 1500 }).toBeGreaterThan(0)
  await expect(user.getByTestId('chamada-sem-som')).toHaveCount(0)
  await fotografar(user, 'a-receber')
  await fotografar(admin, 'a-ligar')
  await user.getByTestId('chamada-atender').click()

  // O som passa nos dois sentidos.
  await fase(admin, 'em-curso')
  await fase(user, 'em-curso')
  await expect.poll(() => somRecebido(admin), { timeout: 10_000 }).toBeGreaterThan(0)
  await expect.poll(() => somRecebido(user), { timeout: 10_000 }).toBeGreaterThan(0)
  await expect(user.getByTestId('chamada-estado')).toHaveText(/^0:0[1-9]$/)
  await fotografar(user, 'em-curso')
  await fotografar(admin, 'em-curso-conversa')

  // Silenciado, deixa de chegar som ao outro lado.
  await user.getByTestId('chamada-mudo').click()
  await expect(user.getByTestId('chamada-mudo')).toHaveAttribute('aria-pressed', 'true')
  await admin.waitForTimeout(1000)
  const antes = await somRecebido(admin)
  await admin.waitForTimeout(1000)
  expect((await somRecebido(admin)) - antes).toBeLessThan(1e-4)

  // A chamada continua ao mudar de página.
  await user.evaluate(() => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => void } } }).useNuxtApp().$router.push('/planos'))
  await expect(user).toHaveURL(/planos/)
  await fase(user, 'em-curso')
  await user.getByTestId('chamada-desligar').click()
  await expect(admin.getByTestId('chamada-estado')).toHaveText('Chamada terminada')
  await expect(admin.getByTestId('mensagem-chamada')).toHaveText(/Chamada de voz \(0:\d\d\)/)
  await expect(user.getByTestId('chamada')).toHaveCount(0, { timeout: 10_000 })

  // Recusar. Agora a app já teve gestos: toca logo, sem aviso.
  const notasAntes = await notas(user)
  await admin.getByTestId('chamada-ligar').click()
  await fase(user, 'a-receber')
  await expect.poll(() => notas(user), { timeout: 1500 }).toBeGreaterThan(notasAntes)
  await expect(user.getByTestId('chamada-sem-som')).toHaveCount(0)
  await user.getByTestId('chamada-recusar').click()
  await expect(admin.getByTestId('chamada-estado')).toHaveText('Chamada recusada')
  await expect(user.getByTestId('chamada')).toHaveCount(0)

  // Cancelar antes de atender: fica como chamada não atendida, por ler.
  await admin.getByTestId('chamada-ligar').click()
  await fase(user, 'a-receber')
  await admin.getByTestId('chamada-desligar').click()
  await expect(admin.getByTestId('chamada')).toHaveCount(0)
  await expect(user.getByTestId('chamada-estado')).toHaveText('Chamada não atendida')
  await user.goto('/mensagens')
  await expect(user.getByTestId('mensagem-chamada')).toHaveCount(3)
  await expect(user.getByTestId('mensagem-chamada').last()).toHaveText('Chamada não atendida')
  await expect(admin.getByTestId('mensagem-chamada').last()).toHaveText('Chamada sem resposta')
  await fotografar(user, 'historico')

  // Fechar a página a meio desliga o outro lado.
  await admin.getByTestId('chamada-ligar').click()
  await user.getByTestId('chamada-atender').click()
  await fase(admin, 'em-curso')
  await user.goto('about:blank')
  await expect(admin.getByTestId('chamada-estado')).toHaveText('Chamada terminada')
  await user.context().close()
  await admin.context().close()
})

// Como no telemóvel: só toca um elemento de som autorizado durante um toque da pessoa.
test('a voz ouve-se com as regras de som do telemóvel, mesmo se o browser a bloquear', async ({ browser }) => {
  const telemovel = async () => {
    const p = await abrirPagina(browser)
    await p.addInitScript(() => {
      const w = window as unknown as { __recusar: boolean; __modos: string[]; __gesto: number }
      w.__recusar = false
      w.__modos = []
      w.__gesto = -Infinity
      for (const g of ['click', 'touchend']) window.addEventListener(g, () => (w.__gesto = performance.now()), true)
      const autorizados = new WeakSet<HTMLMediaElement>()
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        const noGesto = performance.now() - w.__gesto < 50
        if (noGesto) autorizados.add(this)
        if (!noGesto && (w.__recusar || !autorizados.has(this))) return Promise.reject(new DOMException('x', 'NotAllowedError'))
        return play.call(this)
      }
      let tipo = 'auto'
      Object.defineProperty(navigator, 'audioSession', {
        value: { get type() { return tipo }, set type(v: string) { w.__modos.push((tipo = v)) } },
      })
    })
    return p
  }
  const aTocar = (p: Page) =>
    p.getByTestId('chamada-som').evaluate((a: HTMLAudioElement) => !a.paused && !!a.srcObject)
  const admin = await telemovel()
  const registo = await registarConta(admin, { email: ADMIN.email, nome: 'Admin' })
  if (!registo.ok()) expect((await admin.request.post('/api/conta/entrar', { data: ADMIN })).ok()).toBe(true)
  const user = await telemovel()
  const email = emailUnico('telemovel')
  await novaConta(user, 'Rui Costa', email)
  const contactos = (await (await admin.request.get('/api/mensagens/contactos')).json()) as { id: number; email: string }[]
  await admin.goto(`/mensagens?com=${contactos.find((c) => c.email === email)!.id}`)
  await esperarDados(admin)
  await user.goto('/contas')
  await user.waitForLoadState('networkidle')

  await admin.getByTestId('chamada-ligar').click()
  await fase(user, 'a-receber')
  await user.getByTestId('chamada-atender').click()
  await fase(admin, 'em-curso')
  await fase(user, 'em-curso')
  for (const p of [admin, user]) {
    await expect.poll(() => aTocar(p)).toBe(true)
    await expect(p.getByTestId('chamada-sem-voz')).toHaveCount(0)
  }
  // iPhone: o toque sai mesmo em silêncio e a conversa usa o modo de falar e ouvir.
  const modos = (p: Page) => p.evaluate(() => (window as unknown as { __modos: string[] }).__modos)
  expect(await modos(user)).toEqual(['playback', 'auto', 'play-and-record'])
  expect(await modos(admin)).toEqual(['play-and-record'])

  // O sistema pausa a voz e recusa retomá-la sozinha: a barra avisa e um toque resolve.
  await user.evaluate(() => {
    ;(window as unknown as { __recusar: boolean }).__recusar = true
    document.querySelector<HTMLAudioElement>('[data-testid="chamada-som"]')!.pause()
  })
  await expect(user.getByTestId('chamada-sem-voz')).toBeVisible()
  await user.getByTestId('chamada-nome').click()
  await expect(user.getByTestId('chamada-sem-voz')).toHaveCount(0)
  expect(await aTocar(user)).toBe(true)

  await user.getByTestId('chamada-desligar').click()
  await expect(admin.getByTestId('chamada-estado')).toHaveText('Chamada terminada')
  expect(await aTocar(user)).toBe(false)
  expect((await modos(user)).at(-1)).toBe('auto')
  await user.context().close()
  await admin.context().close()
})

test('sem microfone a chamada não começa e diz porquê', async ({ page }) => {
  await novaConta(page)
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError'))
  })
  await page.goto('/mensagens')
  await page.getByTestId('chamada-ligar').first().click()
  await expect(page.getByTestId('chamada-estado')).toHaveText('Autoriza o microfone no browser para falar.')
  await page.getByTestId('chamada-fechar').click()
  await expect(page.getByTestId('chamada')).toHaveCount(0)
})
