/**
 * Capturas do guia «Como utilizar» (página Informação). Corre com
 * `npm run guia:imagens` e grava `public/guia/<passo>-<n>.jpg`; os nomes são os
 * de `app/utils/guia.ts`. O elemento onde o utilizador deve tocar fica realçado
 * com um contorno laranja.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { registarConta } from '../../tests/e2e/ajudantes'

const PASTA = 'public/guia'

/** Realça o elemento onde tocar e põe-no ao centro do ecrã. */
async function realcar(alvo: Locator) {
  await alvo.evaluate((el) => {
    el.scrollIntoView({ block: 'center' })
    ;(el as HTMLElement).style.outline = '3px solid #f59e0b'
    ;(el as HTMLElement).style.outlineOffset = '3px'
  })
}

async function limparRealce(page: Page) {
  await page.evaluate(() =>
    document.querySelectorAll<HTMLElement>('[style*="outline"]').forEach((el) => {
      el.style.outline = ''
      el.style.outlineOffset = ''
    }),
  )
}

/** Captura do ecrã visível (com o elemento realçado ao centro, se houver). */
async function capturar(page: Page, nome: string) {
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${PASTA}/${nome}.jpg`, type: 'jpeg', quality: 62 })
  await limparRealce(page)
}

/** Vai ao topo da página antes de capturar (listas e resultados). */
async function capturarTopo(page: Page, nome: string) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await capturar(page, nome)
}

async function abrirInserir(page: Page) {
  const botao = page.locator('.topo__botao')
  if ((await botao.getAttribute('aria-expanded')) !== 'true') await botao.click()
  const inserir = page.getByTestId('menu-ver-inserir')
  if ((await inserir.getAttribute('aria-expanded')) !== 'true') await inserir.click()
}

test('guia: capturas dos passos', async ({ page, browser }) => {
  // O administrador com quem a Ana fala (email de PM_ADMIN_EMAILS no playwright.config.ts).
  const outro = await browser.newContext()
  await registarConta(outro, { email: 'admin-e2e@teste.pt', nome: 'Carla', apelido: 'Santos' })
  await outro.close()

  // Sem a barra do Nuxt DevTools (só existe em desenvolvimento).
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const estilo = document.createElement('style')
      estilo.textContent = '[id^="nuxt-devtools"], nuxt-devtools-frame { display: none !important; }'
      document.head.appendChild(estilo)
    })
  })

  // 1. Criar o login.
  await page.goto('/informacao')
  await page.waitForLoadState('networkidle')
  await realcar(page.getByTestId('botao-login'))
  await capturar(page, 'login-1')

  await page.goto('/entrar')
  await page.getByRole('tab', { name: 'Criar conta' }).click()
  await page.fill('#entrar-nome', 'Ana')
  await page.fill('#entrar-apelido', 'Costa')
  await page.fill('#entrar-email', `ana-${Date.now()}@exemplo.pt`)
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'login-2')
  const envio = page.waitForResponse('**/api/conta/registar/codigo')
  await page.click('button[type="submit"]')
  await page.fill('#entrar-codigo', ((await (await envio).json()) as { codigo: string }).codigo)
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'login-3')
  await page.click('button[type="submit"]')
  await page.fill('#entrar-password', 'uma-password-segura')
  await page.fill('#entrar-confirmar', 'uma-password-segura')
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'login-4')
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => !url.pathname.startsWith('/entrar'))
  await page.waitForFunction(() => Boolean(window.__db) && window.__db!.obterVersaoLocal() >= 0)
  await page.waitForLoadState('networkidle')
  await capturarTopo(page, 'login-5')

  // 2. Criar as contas bancárias.
  await abrirInserir(page)
  await realcar(page.locator('#menu-principal a[href="/contas/inserir"]').first())
  await capturar(page, 'contas-1')
  await page.goto('/contas/inserir')
  await page.selectOption('#conta-tipo', 'Ordem')
  await page.fill('#conta-iban', 'PT50 0002 0123 1234 5678 9015 4')
  await page.fill('#conta-nome', 'Banco Principal')
  await page.fill('#conta-valor', '1500')
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'contas-2')
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/contas$/)
  await expect(page.getByTestId('conta')).toHaveCount(1)
  await capturarTopo(page, 'contas-3')

  // 3. Criar o plano do mês.
  await page.goto('/planos/inserir')
  await page.fill('#plano-necessidade', '50')
  await page.fill('#plano-lazer', '30')
  await page.fill('#plano-poupanca', '20')
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'plano-1')
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => !url.pathname.endsWith('/inserir'))
  await page.goto('/planos')
  await page.waitForLoadState('networkidle')
  await capturarTopo(page, 'plano-2')

  // 4. Registar os rendimentos.
  await page.goto('/rendimentos/inserir')
  await page.fill('#rend-descricao', 'Salário de novembro')
  await page.fill('#rend-valor', '1200')
  await realcar(page.locator('button[type="submit"]'))
  await capturar(page, 'rendimentos-1')
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/rendimentos$/)
  await page.waitForLoadState('networkidle')
  await capturarTopo(page, 'rendimentos-2')

  // 5. Registar os gastos (e reforçar o plano).
  await page.goto('/gastos/inserir')
  await page.selectOption('#gasto-tipo', 'Necessidade')
  await page.fill('#gasto-descricao', 'Supermercado')
  await page.fill('#gasto-valor', '85,40')
  await expect(page.getByTestId('disponivel-plano')).toBeVisible()
  await realcar(page.getByTestId('disponivel-plano'))
  await capturar(page, 'gastos-1')
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/gastos$/)
  await page.waitForLoadState('networkidle')
  await capturarTopo(page, 'gastos-2')
  await page.goto('/planos/reforcar')
  await page.waitForLoadState('networkidle')
  await capturarTopo(page, 'gastos-3')

  // 6. Criar o desafio: precisa de uma conta Poupança (ou de investimento).
  await page.goto('/contas/inserir')
  await page.selectOption('#conta-tipo', 'Poupança')
  await page.fill('#conta-nome', 'Poupança')
  await page.selectOption('#conta-subtipo', 'Poupança Normal')
  await page.selectOption('#conta-mae', { label: 'Banco Principal' })
  await realcar(page.locator('#conta-subtipo'))
  await capturar(page, 'desafio-1')
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/contas$/)
  await expect(page.getByTestId('conta')).toHaveCount(2)
  // Algum dinheiro na Poupança, para o desafio ter valores.
  await page.evaluate(async () => {
    const db = window.__db!
    const contas = await db.listar('contas')
    const ordem = contas.find((c) => c.tipo_de_conta === 'Ordem')!
    const poupanca = contas.find((c) => c.tipo_de_conta === 'Poupança')!
    await db.transferencia({
      id_conta_origem: ordem.id_conta,
      id_conta_destino: poupanca.id_conta,
      valor: 100000,
      data: new Date().toISOString().slice(0, 10),
      descricao: 'Poupança do mês',
    })
  })

  await page.goto('/desafios')
  await page.waitForLoadState('networkidle')
  const sigla = 'EUR'
  await page.fill(`#desafio-pct-${sigla}`, '10')
  await page.fill(`#simular-anos-${sigla}`, '5')
  const criar = page.getByRole('button', { name: 'Criar simulação' })
  await realcar(criar)
  await capturar(page, 'desafio-2')
  await criar.click()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
  // Mais um depósito na Poupança (1000 € -> 1060 €, objetivo do ano 1: 1100 €):
  // a bola do ano 1 fica verde e vermelha (em andamento) e o card Variação mostra +60 €.
  await page.evaluate(async () => {
    const db = window.__db!
    const contas = await db.listar('contas')
    const ordem = contas.find((c) => c.tipo_de_conta === 'Ordem')!
    const poupanca = contas.find((c) => c.tipo_de_conta === 'Poupança')!
    await db.transferencia({
      id_conta_origem: ordem.id_conta,
      id_conta_destino: poupanca.id_conta,
      valor: 6000,
      data: new Date().toISOString().slice(0, 10),
      descricao: 'Reforço da poupança',
    })
  })
  const emAndamento = page.getByTestId('objetivo-em-andamento').first()
  await expect(emAndamento).toBeVisible()
  await realcar(emAndamento)
  await capturar(page, 'desafio-3')

  // 7. Falar com o administrador.
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await realcar(page.getByTestId('topo-mensagens'))
  await capturar(page, 'mensagens-1')
  await page.goto('/mensagens')
  await page.getByTestId('mensagem-campo').fill('Bom dia! Como partilho o meu espaço?')
  await realcar(page.getByTestId('mensagem-enviar'))
  await capturar(page, 'mensagens-2')
  await page.getByTestId('mensagem-enviar').click()
  await expect(page.getByTestId('mensagem')).toHaveCount(1)
  await page.context().grantPermissions(['microphone'])
  await page.getByTestId('voz-gravar').click()
  await expect(page.getByTestId('voz-tempo')).toContainText('0:03')
  await realcar(page.getByTestId('voz-enviar'))
  await capturar(page, 'mensagens-3')
  await page.getByTestId('voz-enviar').click()
  await expect(page.getByTestId('mensagem-voz')).toBeVisible()
  await page.getByTestId('chamada-ligar').click()
  await expect(page.getByTestId('chamada-estado')).toHaveText('A ligar…')
  await realcar(page.getByTestId('chamada-desligar'))
  await capturar(page, 'mensagens-5')
  await page.getByTestId('chamada-desligar').click()
  // Em desenvolvimento não há service worker: simula-se só o suporte do browser, para a
  // app mostrar o convite das notificações como em produção.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'default' })
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve({}) })
  })
  await page.goto('/mensagens')
  await expect(page.getByTestId('mensagem-voz')).toBeVisible()
  await realcar(page.getByTestId('notificacoes-ativar'))
  await capturar(page, 'mensagens-4')
})
