// Smoke test de offline: serve a build de produção, cria uma conta com dados e
// verifica que, sem internet, a app abre e mostra a fotografia guardada no
// browser (o service worker serve o index.html + assets precacheados).
// Uso: node scripts/offline-smoke.mjs  (requer `npm run build` primeiro)
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORTA = 3001
const BASE = `http://localhost:${PORTA}`

const pastaDados = mkdtempSync(join(tmpdir(), 'pm-smoke-'))
const servidor = spawn('node', ['.output/server/index.mjs'], {
  cwd: process.cwd(),
  // Base de dados própria (PGlite numa pasta temporária), sem DATABASE_URL.
  env: { ...process.env, PORT: String(PORTA), NITRO_PORT: String(PORTA), PM_DATA_DIR: pastaDados, DATABASE_URL: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})

// Sem RESEND_API_KEY o email com o código fica no registo do servidor.
let registoDoServidor = ''
servidor.stdout.on('data', (bocado) => {
  registoDoServidor += bocado
  process.stdout.write(bocado)
})

async function codigoDoEmail() {
  for (let i = 0; i < 50; i += 1) {
    const codigo = /\n(\d{6})\n/.exec(registoDoServidor)?.[1]
    if (codigo) return codigo
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('O código não apareceu no registo do servidor')
}

async function esperarServidor() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const resposta = await fetch(`${BASE}/`)
      if (resposta.ok) return
    } catch {
      // ainda a arrancar
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('Servidor não arrancou a tempo')
}

function verificar(condicao, mensagem) {
  if (!condicao) throw new Error(`FALHOU: ${mensagem}`)
  console.log(`  ✓ ${mensagem}`)
}

let browser
try {
  await esperarServidor()
  console.log('Servidor de produção em', BASE)

  browser = await chromium.launch()
  const context = await browser.newContext()
  const page = await context.newPage()

  // 0) Conta com dados: regista-se e cria uma conta bancária pela API.
  const envio = await page.request.post(`${BASE}/api/conta/registar/codigo`, {
    data: { email: 'smoke@teste.pt', nome: 'Smoke', apelido: 'Teste' },
  })
  const pedidoRegisto = await envio.json()
  verificar(envio.ok() && !('codigo' in pedidoRegisto), 'em produção o código só vai no email')
  const { pedido } = pedidoRegisto
  const confirmacao = await page.request.post(`${BASE}/api/conta/registar/confirmar`, {
    data: { pedido, codigo: await codigoDoEmail() },
  })
  verificar(confirmacao.ok(), 'email confirmado com o código')
  const registo = await page.request.post(`${BASE}/api/conta/registar`, {
    data: { pedido, password: 'password-smoke', dispositivo: 'Smoke' },
  })
  verificar(registo.ok(), 'conta criada')
  const { espacos } = await registo.json()
  const operacao = await page.request.post(`${BASE}/api/espacos/${espacos[0].id}/operacao`, {
    data: {
      tipo: 'criar',
      recurso: 'contas',
      corpo: { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 1000, nome: 'Conta Offline' },
    },
  })
  verificar(operacao.ok(), 'conta bancária criada no servidor')

  // 1) Online: carrega (descarrega a fotografia) e regista o service worker + precache.
  await page.goto(`${BASE}/`)
  // Espera o service worker ficar ativo. Com `registerType: 'prompt'` (sem
  // clientsClaim) a primeira visita não fica controlada: só depois de recarregar.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, {
    timeout: 20000,
  })
  await page.waitForTimeout(1500) // folga para o precache terminar

  const caches = await page.evaluate(async () => {
    const nomes = await caches.keys()
    const precache = nomes.find((n) => n.includes('precache'))
    const tamanho = precache ? (await (await caches.open(precache)).keys()).length : 0
    return { precache: tamanho }
  })
  verificar(caches.precache > 20, `precache tem ${caches.precache} entradas`)

  // 2) Fica offline.
  await context.setOffline(true)

  // 3) Recarrega — deve ser servido pelo service worker.
  await page.reload({ waitUntil: 'domcontentloaded' })

  // 4) Verifica que a app renderiza.
  await page.waitForSelector('main', { timeout: 20000 })
  const titulo = await page.title()
  const corpo = await page.locator('body').innerText()
  verificar(titulo.toLowerCase().includes('personal'), `título offline: "${titulo}"`)
  verificar(
    corpo.includes('Painel') || corpo.includes('Personal Management') || corpo.includes('Contas'),
    'app renderiza conteúdo (Painel/Personal/Contas)',
  )

  // 5) Navegação offline para /contas: mostra os dados da fotografia guardada.
  await page.goto(`${BASE}/contas`).catch(() => {})
  await page.waitForSelector('text=Conta Offline', { timeout: 20000 })
  verificar(true, 'offline, /contas mostra os dados guardados no browser')
  verificar(await page.locator('.aviso-offline').isVisible(), 'aviso de só leitura visível')

  console.log('\nOffline smoke test: OK')
} catch (erro) {
  console.error(erro.message)
  process.exitCode = 1
} finally {
  // Fecha sempre o browser (senão o processo fica pendurado em caso de erro).
  await browser?.close().catch(() => {})
  servidor.kill()
  rmSync(pastaDados, { recursive: true, force: true })
}
