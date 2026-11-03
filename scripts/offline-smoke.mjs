// Smoke test de offline: serve a build de produção e verifica que a app abre e
// navega offline (o service worker serve o index.html + assets precacheados).
// Uso: node scripts/offline-smoke.mjs  (requer `npm run build` primeiro)
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'

const PORTA = 3001
const BASE = `http://localhost:${PORTA}`

const servidor = spawn('node', ['.output/server/index.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORTA), NITRO_PORT: String(PORTA) },
  stdio: 'inherit',
})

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

  // 1) Online: carrega e regista o service worker + precache.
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

  // 5) Navegação client-side offline (ex.: /contas).
  await page.goto(`${BASE}/contas`).catch(() => {})
  await page.waitForSelector('main', { timeout: 20000 })
  const corpoContas = await page.locator('body').innerText()
  verificar(
    corpoContas.toLowerCase().includes('conta'),
    'navegação offline para /contas funciona',
  )

  console.log('\nOffline smoke test: OK')
} catch (erro) {
  console.error(erro.message)
  process.exitCode = 1
} finally {
  // Fecha sempre o browser (senão o processo fica pendurado em caso de erro).
  await browser?.close().catch(() => {})
  servidor.kill()
}
