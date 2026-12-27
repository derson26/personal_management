import { test } from '@playwright/test'
import { esperarDados, expect, novaConta } from './ajudantes'

// Estes testes criam as próprias contas (dois utilizadores, dois contextos).

const CONTA = { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 1000 }

test('convidar, aceitar e editar um espaço partilhado', async ({ browser }) => {
  const ctxAna = await browser.newContext()
  const ctxRui = await browser.newContext()
  const ana = await ctxAna.newPage()
  const rui = await ctxRui.newPage()

  await novaConta(ana, 'Ana')
  const emailRui = await novaConta(rui, 'Rui')
  await ana.evaluate(async (c) => window.__db!.criar('contas', { ...c, nome: 'Conta da Ana' }), CONTA)

  // Antes do convite, o Rui não acede ao espaço da Ana.
  const idEspacoAna = await ana.evaluate(() => window.__db!.obterEspacoAtual())
  expect((await rui.request.get(`/api/espacos/${idEspacoAna}/snapshot`)).status()).toBe(404)

  // A Ana convida o Rui pela página Partilha.
  await ana.goto('/partilha')
  await ana.fill('#partilha-email', emailRui)
  await ana.click('button:has-text("Convidar")')
  await expect(ana.locator(`text=${emailRui}`)).toBeVisible()

  // O Rui vê o convite, aceita e passa a ver os dados da Ana.
  await rui.goto('/partilha')
  await rui.click('button:has-text("Aceitar")')
  await expect
    .poll(async () => rui.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome)), {
      timeout: 20_000,
    })
    .toEqual(['Conta da Ana'])
  // Os dados próprios do Rui estão vazios: não há escolha a fazer.
  await expect(rui.getByTestId('partilha-sair')).toBeVisible()
  await expect(rui.locator('#partilha-espaco')).toHaveCount(0)

  // O Rui escreve; a Ana vê a alteração sem recarregar (verificação periódica).
  await rui.evaluate(async (c) => window.__db!.criar('contas', { ...c, nome: 'Conta do Rui' }), CONTA)
  await expect
    .poll(async () => ana.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome).sort()), {
      timeout: 40_000,
      intervals: [1000],
    })
    .toEqual(['Conta da Ana', 'Conta do Rui'])

  // O Rui não pode apagar os dados do espaço (só o dono).
  const apagar = await rui.evaluate(async () => {
    try {
      await window.__db!.apagar()
      return 'apagou'
    } catch (e) {
      return (e as Error).message
    }
  })
  expect(apagar).toContain('Só o dono')

  // A Ana remove o Rui: deixa de ter acesso.
  await ana.goto('/partilha')
  await ana.click('li:has-text("Rui") button:has-text("Remover")')
  await ana.click('.modal button:has-text("Confirmar")')
  await expect
    .poll(async () => (await rui.request.get(`/api/espacos/${idEspacoAna}/snapshot`)).status())
    .toBe(404)

  await ctxAna.close()
  await ctxRui.close()
})

test('o espaço partilhado abre ao entrar noutro dispositivo', async ({ browser }) => {
  const ctxAna = await browser.newContext()
  const ctxRui = await browser.newContext()
  const ana = await ctxAna.newPage()
  const rui = await ctxRui.newPage()
  await novaConta(ana, 'Ana')
  const emailRui = await novaConta(rui, 'Rui')
  // O Rui também tem dados no espaço pessoal: conta a escolha, não o espaço vazio.
  await rui.evaluate(async (c) => window.__db!.criar('contas', { ...c, nome: 'Conta do Rui' }), CONTA)
  await ana.evaluate(async (c) => window.__db!.criar('contas', { ...c, nome: 'Conta da Ana' }), CONTA)
  const idEspacoAna = await ana.evaluate(() => window.__db!.obterEspacoAtual())
  await ana.request.post(`/api/espacos/${idEspacoAna}/convites`, { data: { email: emailRui } })

  await rui.goto('/partilha')
  await rui.click('button:has-text("Aceitar")')
  await expect(rui.locator('#partilha-espaco')).toHaveValue(String(idEspacoAna))
  await expect(rui.locator('#partilha-espaco option')).toHaveText(['Os meus dados', 'Dados de Ana E2E'])
  await expect
    .poll(async () => (await (await rui.request.get('/api/conta')).json()).espacoAtual)
    .toBe(idEspacoAna)

  // Outro dispositivo (sem nada guardado): entra com email e password.
  const ctxNovo = await browser.newContext()
  const novo = await ctxNovo.newPage()
  await novo.goto('/entrar')
  await novo.fill('input[type="email"]', emailRui)
  await novo.fill('input[type="password"]', 'password-de-teste')
  await novo.click('form button[type="submit"]')
  await novo.waitForURL('/')
  await esperarDados(novo)
  expect(await novo.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome))).toEqual(['Conta da Ana'])

  await ctxAna.close()
  await ctxRui.close()
  await ctxNovo.close()
})

test('deixar de partilhar volta aos dados próprios e não se criam espaços', async ({ browser }) => {
  const ctxAna = await browser.newContext()
  const ctxRui = await browser.newContext()
  const ana = await ctxAna.newPage()
  const rui = await ctxRui.newPage()
  await novaConta(ana, 'Ana')
  const emailRui = await novaConta(rui, 'Rui')
  const idAna = await ana.evaluate(() => window.__db!.obterEspacoAtual())
  const idRui = await rui.evaluate(() => window.__db!.obterEspacoAtual())
  await ana.request.post(`/api/espacos/${idAna}/convites`, { data: { email: emailRui } })

  await rui.goto('/partilha')
  await rui.click('button:has-text("Aceitar")')
  await rui.getByTestId('partilha-sair').click()
  await rui.click('.modal button:has-text("Confirmar")')
  await expect.poll(() => rui.evaluate(() => window.__db!.obterEspacoAtual())).toBe(idRui)
  await expect(rui.locator('#partilha-email')).toBeVisible()
  await expect(rui.getByTestId('partilha-sair')).toHaveCount(0)
  expect((await rui.request.get(`/api/espacos/${idAna}/snapshot`)).status()).toBe(404)

  await rui.request.post('/api/espacos', { data: { nome: 'Extra' } })
  expect((await (await rui.request.get('/api/conta')).json()).espacos).toHaveLength(1)

  await ctxAna.close()
  await ctxRui.close()
})

test('um convite só serve para o email convidado', async ({ browser }) => {
  const ctxAna = await browser.newContext()
  const ctxEva = await browser.newContext()
  const ana = await ctxAna.newPage()
  const eva = await ctxEva.newPage()
  await novaConta(ana, 'Ana')
  await novaConta(eva, 'Eva')
  await esperarDados(ana)

  const idEspaco = await ana.evaluate(() => window.__db!.obterEspacoAtual())
  const convite = await ana.request.post(`/api/espacos/${idEspaco}/convites`, { data: { email: 'outra-pessoa@teste.pt' } })
  const { id } = await convite.json()
  expect((await eva.request.post(`/api/convites/${id}/aceitar`, { data: {} })).status()).toBe(404)

  await ctxAna.close()
  await ctxEva.close()
})
