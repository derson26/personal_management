import { expect, test, type Page } from '@playwright/test'
import { emailUnico, esperarDados, novaConta } from './ajudantes'

/** Conta admin dos testes (PM_ADMIN_EMAILS no playwright.config.ts). */
const ADMIN = 'admin-e2e@teste.pt'
const PASSWORD = 'password-de-teste'

async function entrarComoAdmin(page: Page): Promise<void> {
  const dados = { email: ADMIN, password: PASSWORD, dispositivo: 'Playwright' }
  const registo = await page.request.post('/api/conta/registar', { data: { ...dados, nome: 'Admin' } })
  if (!registo.ok()) expect((await page.request.post('/api/conta/entrar', { data: dados })).ok()).toBe(true)
  await page.goto('/')
  await esperarDados(page)
}

const balao = (page: Page, texto: string) => page.getByTestId('mensagem').filter({ hasText: texto })

async function escrever(page: Page, texto: string): Promise<void> {
  await page.getByTestId('mensagem-campo').fill(texto)
  await page.getByTestId('mensagem-enviar').click()
  await expect(balao(page, texto)).toBeVisible()
  await expect(page.getByTestId('mensagem-campo')).toHaveValue('')
}

async function apagar(page: Page, texto: string, opcao: string): Promise<void> {
  await balao(page, texto).getByTestId('mensagem-opcoes').click()
  await page.getByTestId(opcao).click()
  await expect(page.getByTestId('mensagem-apagar')).toHaveCount(0)
}

test('user e admin trocam mensagens e apagam-nas para si ou para todos', async ({ browser }) => {
  const contextoAdmin = await browser.newContext()
  const admin = await contextoAdmin.newPage()
  await entrarComoAdmin(admin)
  const contextoUser = await browser.newContext()
  const user = await contextoUser.newPage()
  const email = emailUnico('mensagens')
  // Nome único: o admin é partilhado pelos testes que correm ao mesmo tempo.
  const nome = `Marta ${email.split('@')[0]}`
  await novaConta(user, nome, email)

  // O user só tem o administrador e não pode começar uma mensagem para outros.
  await user.getByTestId('topo-mensagens').click()
  await expect(user).toHaveURL(/\/mensagens/)
  // Com um só administrador (o dos testes) a conversa abre sozinha.
  await expect(user.getByTestId('conversa-titulo')).toHaveText('Admin - Admin')
  await expect(user.getByTestId('mensagem-nova')).toHaveCount(0)
  await escrever(user, 'Preciso de ajuda')
  await escrever(user, 'Mensagem por engano')

  // O admin vê o aviso das mensagens por ler e responde.
  await admin.reload()
  await expect(admin.getByTestId('topo-mensagens-badge')).toBeVisible()
  await admin.getByTestId('topo-mensagens').click()
  const conversa = admin.getByTestId('conversa').filter({ hasText: nome })
  await expect(conversa.getByTestId('conversa-por-ler')).toHaveText('2')
  await conversa.click()
  await expect(admin.getByTestId('conversa-titulo')).toHaveText(nome)
  await expect(balao(admin, 'Preciso de ajuda')).toBeVisible()
  await escrever(admin, 'Claro, diz')

  // Chega ao user sem recarregar, e as dele ficam como vistas.
  await expect(balao(user, 'Claro, diz')).toBeVisible({ timeout: 15_000 })
  await expect(balao(user, 'Preciso de ajuda').getByTestId('mensagem-estado')).toHaveText('Vista')

  // Apagar para todos: a outra pessoa vê «Mensagem apagada».
  await apagar(user, 'Mensagem por engano', 'apagar-todos')
  await expect(balao(user, 'Apagaste esta mensagem')).toBeVisible()
  await expect(balao(admin, 'Mensagem apagada')).toBeVisible({ timeout: 15_000 })
  await expect(balao(admin, 'Mensagem por engano')).toHaveCount(0)

  // Nas recebidas só há «Apagar para mim»; a outra pessoa continua a vê-la.
  await balao(user, 'Claro, diz').getByTestId('mensagem-opcoes').click()
  await expect(user.getByTestId('apagar-todos')).toHaveCount(0)
  await user.getByTestId('apagar-mim').click()
  await expect(balao(user, 'Claro, diz')).toHaveCount(0)
  await admin.reload()
  await expect(balao(admin, 'Claro, diz')).toBeVisible()

  // A página não desliza: só a lista das mensagens.
  expect(await user.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)

  if (process.env.CAPTURAS) {
    const n = test.info().project.name
    await admin.screenshot({ path: `${process.env.CAPTURAS}/${n}-admin.png` })
    await user.getByTestId('mensagem-opcoes').first().click()
    await user.screenshot({ path: `${process.env.CAPTURAS}/${n}-user.png` })
  }
  await contextoUser.close()
  await contextoAdmin.close()
})

test('o admin escreve às pessoas escolhidas ou a todos e apaga em todas as conversas', async ({ browser }) => {
  const contextoAdmin = await browser.newContext()
  const admin = await contextoAdmin.newPage()
  await entrarComoAdmin(admin)
  const contextos = [await browser.newContext(), await browser.newContext()]
  const pessoas = await Promise.all(contextos.map((c) => c.newPage()))
  const emails = [emailUnico('difusao'), emailUnico('difusao')]
  for (const [i, p] of pessoas.entries()) await novaConta(p, `Pessoa ${i + 1}`, emails[i])

  await admin.goto('/mensagens')
  await admin.getByTestId('mensagem-nova').click()
  for (const email of emails) {
    await admin.fill('#nova-procurar', email)
    await admin.getByTestId('nova-pessoa').filter({ hasText: email }).locator('input').check()
  }
  const aviso = `Aviso ${emails[0]}`
  await admin.fill('#nova-texto', aviso)
  await expect(admin.getByTestId('nova-enviar')).toHaveText('Enviar a 2 pessoas')
  if (process.env.CAPTURAS) await admin.screenshot({ path: `${process.env.CAPTURAS}/${test.info().project.name}-nova.png` })
  await admin.getByTestId('nova-enviar').click()
  await expect(admin.getByText('Mensagem enviada a 2 pessoas.')).toBeVisible()

  const recebidas = async (p: Page) => {
    const conversas = await (await p.request.get('/api/mensagens')).json()
    const id = conversas.find((c: { ultima: unknown }) => c.ultima).contacto.id
    return (await (await p.request.get(`/api/mensagens/conversa/${id}`)).json()).mensagens as { texto: string; apagada: boolean }[]
  }
  for (const p of pessoas) expect((await recebidas(p)).map((m) => m.texto)).toContain(aviso)

  await admin.getByTestId('conversa').filter({ hasText: aviso }).first().click()
  await apagar(admin, aviso, 'apagar-difusao')
  await expect(balao(admin, 'Apagaste esta mensagem')).toBeVisible()
  for (const p of pessoas) expect((await recebidas(p)).some((m) => m.apagada)).toBe(true)

  // A todos.
  const geral = `Para todos ${emails[1]}`
  await admin.goto('/mensagens')
  await admin.getByTestId('mensagem-nova').click()
  await admin.getByTestId('nova-para-todos').check()
  await admin.fill('#nova-texto', geral)
  await admin.getByTestId('nova-enviar').click()
  await expect(admin.getByText(/Mensagem enviada a \d+ pessoas\./)).toBeVisible()
  for (const p of pessoas) expect((await recebidas(p)).map((m) => m.texto)).toContain(geral)

  // Um user não consegue escrever a outro user nem a todos, mesmo pela API.
  const idOutro = (await (await pessoas[1]!.request.get('/api/conta')).json()).utilizador.id
  for (const para of [[idOutro], 'todos']) {
    const r = await pessoas[0]!.request.post('/api/mensagens', { data: { para, texto: 'x' } })
    expect(r.status()).toBe(403)
  }
  for (const c of [...contextos, contextoAdmin]) await c.close()
})
