import { expect, test, type Page } from '@playwright/test'
import { emailUnico, esperarDados, novaConta } from './ajudantes'

/** Conta admin dos testes (PM_ADMIN_EMAILS no playwright.config.ts). */
const ADMIN = 'admin-e2e@teste.pt'
const PASSWORD = 'password-de-teste'

async function entrarComoAdmin(page: Page): Promise<void> {
  const registo = await page.request.post('/api/conta/registar', {
    data: { email: ADMIN, password: PASSWORD, nome: 'Admin', dispositivo: 'Playwright' },
  })
  if (!registo.ok()) {
    // Já existe (base de desenvolvimento reaproveitada): entra.
    const entrada = await page.request.post('/api/conta/entrar', {
      data: { email: ADMIN, password: PASSWORD, dispositivo: 'Playwright' },
    })
    expect(entrada.ok(), await entrada.text()).toBe(true)
  }
  await page.goto('/')
  await esperarDados(page)
}

test('quem não é admin não vê a página nem a API de administração', async ({ page }) => {
  await novaConta(page)
  expect((await page.request.get('/api/admin')).status()).toBe(403)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/$/)
})

test('o admin vê a utilização e repõe a password; a pessoa tem de a mudar', async ({ browser }) => {
  // A pessoa que perdeu o acesso.
  const contextoUser = await browser.newContext()
  const user = await contextoUser.newPage()
  const email = emailUnico('perdeu')
  await novaConta(user, 'Perdeu', email)

  // O admin.
  const contextoAdmin = await browser.newContext()
  const admin = await contextoAdmin.newPage()
  await entrarComoAdmin(admin)
  await admin.goto('/admin')
  await expect(admin.getByTestId('total-utilizadores')).not.toHaveText('0')
  // Sessões ativas por sistema e por browser (o Chromium dos testes é Linux/Chrome).
  await expect(admin.getByTestId('contagem-sistema').filter({ hasText: 'Linux' })).toBeVisible()
  await expect(admin.getByTestId('contagem-browser').filter({ hasText: 'Chrome' })).toBeVisible()

  await admin.fill('#admin-filtro', email)
  const linha = admin.getByTestId('utilizador-admin')
  await expect(linha).toHaveCount(1)
  await linha.getByRole('button', { name: 'Repor password' }).click()
  await admin.click('.modal button:has-text("Confirmar")')
  const caixa = admin.getByTestId('password-temporaria')
  await expect(caixa).toContainText(email)
  const temporaria = (await caixa.locator('code').textContent())!.trim()
  expect(temporaria).toHaveLength(12)

  // A sessão antiga da pessoa terminou.
  expect((await user.request.get('/api/conta')).status()).toBe(401)

  // Entra com a temporária: só a página Conta abre, até a mudar.
  const contextoNovo = await browser.newContext()
  const pessoa = await contextoNovo.newPage()
  const entrada = await pessoa.request.post('/api/conta/entrar', {
    data: { email, password: temporaria, dispositivo: 'Playwright' },
  })
  expect(entrada.ok()).toBe(true)
  await pessoa.goto('/gastos')
  await expect(pessoa).toHaveURL(/\/conta$/)
  await expect(pessoa.getByTestId('aviso-temporaria')).toBeVisible()

  await pessoa.fill('#conta-atual', temporaria)
  await pessoa.fill('#conta-nova', 'password-nova-1')
  await pessoa.fill('#conta-confirmar', 'password-nova-1')
  await pessoa.locator('form:has(#conta-atual) button[type="submit"]').click()
  await expect(pessoa.getByTestId('aviso-temporaria')).toHaveCount(0)
  await pessoa.goto('/gastos')
  await expect(pessoa).toHaveURL(/\/gastos$/)

  await contextoUser.close()
  await contextoAdmin.close()
  await contextoNovo.close()
})

test('o admin vê o nome, o apelido e o email das contas em «Ver contas»', async ({ browser }) => {
  const contextoUser = await browser.newContext()
  const user = await contextoUser.newPage()
  const email = emailUnico('vercontas')
  await novaConta(user, 'Ana Maria Costa', email)

  const contextoAdmin = await browser.newContext()
  const admin = await contextoAdmin.newPage()
  await entrarComoAdmin(admin)
  await admin.goto('/admin')
  await admin.getByTestId('admin-ver-contas-botao').click()
  const popup = admin.getByTestId('admin-ver-contas')
  await expect(popup).toBeVisible()
  const linha = popup.getByTestId('admin-conta-linha').filter({ hasText: email })
  await expect(linha.getByTestId('admin-conta-nome')).toHaveText('Ana')
  await expect(linha.getByTestId('admin-conta-apelido')).toHaveText('Maria Costa')
  await expect(linha.getByTestId('admin-conta-email')).toHaveText(email)
  await admin.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)

  await contextoUser.close()
  await contextoAdmin.close()
})
