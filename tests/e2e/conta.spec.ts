import { test } from '@playwright/test'
import { emailUnico, esperarDados, expect, novaConta } from './ajudantes'

test('sem sessão, as páginas levam ao ecrã de entrada', async ({ page }) => {
  await page.goto('/contas')
  await expect(page).toHaveURL(/\/entrar$/)
  await expect(page.locator('#entrar-email')).toBeVisible()
})

test('sem sessão, o menu mostra só o idioma e a Informação, que tem o botão Login', async ({ page }) => {
  await page.goto('/informacao')
  await page.click('.topo__botao')
  const menu = page.locator('#menu-principal')
  await expect(menu.getByText('Informação')).toBeVisible()
  await expect(menu.getByText('Idioma')).toBeVisible()
  for (const escondido of ['Painel', 'Finanças', 'Atualizar']) {
    await expect(menu.getByText(escondido, { exact: true })).toHaveCount(0)
  }
  // A secção "O que é" explica a ordem de utilização (7 passos, a começar pelo login).
  const passos = page.getByTestId('como-utilizar').locator('li')
  await expect(passos).toHaveCount(7)
  await expect(passos.first()).toContainText('Criar o login')
  await page.click('.topo__botao') // fecha o menu
  await page.getByTestId('botao-login').click()
  await expect(page).toHaveURL(/\/entrar$/)
})

test('com sessão, o menu completo aparece e a Informação não mostra o botão Login', async ({ page }) => {
  await novaConta(page)
  await page.goto('/informacao')
  await page.click('.topo__botao')
  await expect(page.locator('#menu-principal').getByText('Painel')).toBeVisible()
  await expect(page.getByTestId('botao-login')).toHaveCount(0)
})

test('na lista de dispositivos aparece o sistema de cada sessão', async ({ page }) => {
  await novaConta(page) // dispositivo "Playwright", no Chromium dos testes (Linux)
  await page.goto('/conta')
  await expect(page.getByTestId('sessao-sistema')).toContainText('Linux')
})

test('criar conta, terminar sessão e voltar a entrar', async ({ page }) => {
  const email = emailUnico('ui')
  await page.goto('/entrar')
  await page.click('button:has-text("Criar conta")')
  await expect(page.locator('#entrar-dispositivo')).toHaveCount(0)
  await expect(page.locator('#entrar-password')).toHaveCount(0)
  await page.fill('#entrar-nome', 'Ana')
  await page.fill('#entrar-apelido', 'Costa')
  await page.fill('#entrar-email', email)
  const envio = page.waitForResponse('**/api/conta/registar/codigo')
  await page.click('form button[type=submit]')
  const { codigo } = (await (await envio).json()) as { codigo: string }

  // Passo 2: a password só aparece depois de o código estar certo.
  await expect(page.getByTestId('registo-passo')).toHaveText('Passo 2 de 3')
  await expect(page.getByTestId('entrar-subtitulo')).toContainText(email)
  await expect(page.locator('#entrar-password')).toHaveCount(0)
  await page.fill('#entrar-codigo', codigo === '000000' ? '000001' : '000000')
  await page.click('form button[type=submit]')
  await expect(page.locator('.aviso--erro, [role="alert"]').first()).toContainText('Código errado')
  // Recarregar (ex.: voltar da app do email) mantém o passo.
  await page.reload()
  await page.fill('#entrar-codigo', codigo)
  await page.click('form button[type=submit]')

  // Passo 3: password.
  await expect(page.getByTestId('registo-passo')).toHaveText('Passo 3 de 3')
  await page.fill('#entrar-password', 'password-forte')
  await page.fill('#entrar-confirmar', 'password-forte')
  await page.click('form button[type=submit]')
  await expect(page).toHaveURL(/\/$/)
  await esperarDados(page)

  await page.goto('/conta')
  await expect(page.locator('text=' + email)).toBeVisible()
  await expect(page.locator('#conta-nome')).toHaveValue('Ana Costa')
  // O dispositivo é detetado sozinho.
  await expect(page.getByTestId('sessao-dispositivo')).not.toContainText('sem nome')
  // No telemóvel, o botão Guardar não fica colado ao campo do nome.
  const campo = (await page.locator('#conta-nome').boundingBox())!
  const guardar = (await page.locator('.conta__nome button').boundingBox())!
  const porBaixo = guardar.y - (campo.y + campo.height)
  const aoLado = guardar.x - (campo.x + campo.width)
  expect(Math.max(porBaixo, aoLado)).toBeGreaterThanOrEqual(8)
  await page.click('section:has(h2:has-text("Terminar sessão")) button')
  await expect(page).toHaveURL(/\/entrar$/)

  // Password errada: mensagem genérica.
  await page.fill('#entrar-email', email)
  await page.fill('#entrar-password', 'errada-errada')
  await page.click('form button[type=submit]')
  await expect(page.locator('.aviso--erro, [role="alert"]').first()).toContainText('Email ou password incorretos')

  await page.fill('#entrar-password', 'password-forte')
  await page.click('form button[type=submit]')
  await expect(page).toHaveURL(/\/$/)
})

test('mudar a password termina as sessões dos outros dispositivos', async ({ browser }) => {
  const telemovel = await browser.newContext()
  const portatil = await browser.newContext()
  const pTelemovel = await telemovel.newPage()
  const pPortatil = await portatil.newPage()

  const email = await novaConta(pTelemovel, 'Ana')
  const entrar = await pPortatil.request.post('/api/conta/entrar', {
    data: { email, password: 'password-de-teste', dispositivo: 'Portátil' },
  })
  expect(entrar.ok()).toBe(true)

  const sessoes = await pTelemovel.request.get('/api/conta/sessoes')
  expect((await sessoes.json()).map((s: { dispositivo: string }) => s.dispositivo).sort()).toEqual(['Playwright', 'Portátil'])

  const mudar = await pTelemovel.request.post('/api/conta/password', {
    data: { atual: 'password-de-teste', nova: 'outra-password' },
  })
  expect(mudar.ok()).toBe(true)
  expect((await pTelemovel.request.get('/api/conta')).status()).toBe(200)
  expect((await pPortatil.request.get('/api/conta')).status()).toBe(401)

  await telemovel.close()
  await portatil.close()
})

test('importa os dados que estavam só neste browser (versão antiga)', async ({ browser }) => {
  // Uma base SQLite desta app, como a que ficava no OPFS antes das contas.
  const origem = await browser.newContext()
  const pOrigem = await origem.newPage()
  await novaConta(pOrigem, 'Origem')
  const bytes = await pOrigem.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 4200,
      nome: 'Conta Antiga',
    })
    return Array.from(await window.__db!.exportar())
  })
  await origem.close()

  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto('/entrar')
  await page.evaluate(async (dados) => {
    const raiz = await navigator.storage.getDirectory()
    const gravador = await (await raiz.getFileHandle('pm.db', { create: true })).createWritable()
    await gravador.write(new Uint8Array(dados))
    await gravador.close()
  }, bytes)

  await page.click('button:has-text("Criar conta")')
  await page.fill('#entrar-nome', 'Ana')
  await page.fill('#entrar-apelido', 'Costa')
  await page.fill('#entrar-email', emailUnico('legado'))
  const envio = page.waitForResponse('**/api/conta/registar/codigo')
  await page.click('form button[type=submit]')
  await page.fill('#entrar-codigo', ((await (await envio).json()) as { codigo: string }).codigo)
  await page.click('form button[type=submit]')
  await page.fill('#entrar-password', 'password-forte')
  await page.fill('#entrar-confirmar', 'password-forte')
  await page.click('form button[type=submit]')

  await expect(page.locator('h2:has-text("Importar os dados deste dispositivo")')).toBeVisible()
  await page.click('button:has-text("Importar")')
  await expect(page).toHaveURL(/\/$/)
  const nomes = await page.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome))
  expect(nomes).toEqual(['Conta Antiga'])

  // A base antiga fica arquivada e a importação não volta a ser oferecida.
  const ficheiros = await page.evaluate(async () => {
    const raiz = await navigator.storage.getDirectory()
    const nomes: string[] = []
    for await (const [nome] of (raiz as unknown as { entries(): AsyncIterable<[string, unknown]> }).entries()) {
      nomes.push(nome)
    }
    return nomes
  })
  expect(ficheiros).toContain('pm.legado-importado.db')
  expect(ficheiros).not.toContain('pm.db')
  await ctx.close()
})
