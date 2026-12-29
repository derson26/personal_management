/* Notificações push, carregado pelo service worker (`workbox.importScripts`). */

/** Um aviso só faz um som curto: enquanto a chamada toca é mostrado de novo, para tocar sem parar. */
const REPETIR_MS = 4000
const MAX_A_TOCAR_MS = 50_000
/** Sem `renotify` (iPhone) repetir não faz som: aí só contam os avisos que o servidor repete. */
const VOLTA_A_TOCAR = !!self.Notification && 'renotify' in self.Notification.prototype

/** Chamadas a tocar neste dispositivo, por etiqueta: { id, ciclo }. */
const aTocar = new Map()
/** Chamadas que a pessoa já viu (tocou no aviso ou afastou-o): não voltam a fazer som. */
const vistas = new Set()

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms))

function mostrar(aviso) {
  const silencioso = !!aviso.chamada && vistas.has(aviso.chamada)
  return self.registration.showNotification(aviso.titulo || 'Personal Management', {
    body: aviso.corpo || '',
    icon: '/pwa-192x192.png',
    // Uma por conversa: a nova substitui a anterior e volta a avisar.
    tag: aviso.etiqueta || 'mensagens',
    renotify: !silencioso,
    // Uma chamada a tocar fica no ecrã até a pessoa lhe tocar.
    requireInteraction: !!aviso.chamada,
    ...(silencioso ? { silent: true } : { vibrate: aviso.chamada ? [1000, 500, 1000, 500] : [200, 100, 200] }),
    ...(aviso.acoes ? { actions: aviso.acoes } : {}),
    data: { url: aviso.url || '/mensagens', chamada: aviso.chamada },
  })
}

/** Falso quando a chamada já acabou ou foi atendida (também noutro dispositivo). */
async function aindaToca(id) {
  try {
    const r = await fetch(`/api/chamadas/${id}/estado`, { cache: 'no-store' })
    if (r.ok) return (await r.json()).aTocar === true
    return r.status === 429 || r.status >= 500
  } catch {
    return true
  }
}

async function appAVista() {
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return janelas.some((j) => j.visibilityState === 'visible')
}

/** Toca até ser atendida, recusada, afastada ou terminar. */
async function tocar(aviso) {
  const { chamada: id, etiqueta } = aviso
  const continua = () => aTocar.get(etiqueta)?.id === id
  const fim = Date.now() + MAX_A_TOCAR_MS
  await mostrar(aviso)
  while (Date.now() < fim) {
    await esperar(REPETIR_MS)
    if (!continua()) return
    if (!(await aindaToca(id))) {
      const avisos = await self.registration.getNotifications({ tag: etiqueta })
      // O de «não atendida» tem a mesma etiqueta e fica.
      for (const n of avisos) if (n.data?.chamada === id) n.close()
      break
    }
    // Com a app à vista, toca ela.
    const repetir = VOLTA_A_TOCAR && !(await appAVista())
    if (!continua()) return
    if (repetir) await mostrar(aviso)
  }
  if (continua()) aTocar.delete(etiqueta)
}

function receber(aviso) {
  const { chamada: id, etiqueta } = aviso
  if (!id) {
    // «Chamada não atendida» substitui a que estava a tocar.
    aTocar.delete(etiqueta)
    return mostrar(aviso)
  }
  if (vistas.has(id)) return mostrar(aviso)
  const atual = aTocar.get(etiqueta)
  // Já está a tocar: este aviso só prolonga o tempo do service worker.
  if (atual?.id === id) return VOLTA_A_TOCAR ? atual.ciclo : Promise.all([mostrar(aviso), atual.ciclo])
  const nova = { id }
  aTocar.set(etiqueta, nova)
  nova.ciclo = tocar(aviso)
  return nova.ciclo
}

/** A pessoa já reagiu ao aviso: deixa de tocar. */
function calar({ tag, data }) {
  if (!data?.chamada) return
  vistas.add(data.chamada)
  aTocar.delete(tag)
}

self.addEventListener('push', (evento) => {
  let aviso = {}
  try {
    aviso = evento.data?.json() ?? {}
  } catch {
    // aviso sem conteúdo legível: mostra o genérico
  }
  // Mostra sempre: o Safari retira a autorização a quem recebe avisos sem os mostrar.
  evento.waitUntil(receber(aviso))
})

self.addEventListener('notificationclose', (evento) => calar(evento.notification))

async function recusar(id) {
  await fetch(`/api/chamadas/${id}/terminar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cliente: self.crypto.randomUUID() }),
  }).catch(() => {})
}

/**
 * Diz à app para atender logo esta chamada (`useChamada.ts`). Vai pela cache e não pelo
 * endereço: assim nenhum link recebido de alguém consegue atender e abrir o microfone.
 */
async function pedirParaAtender(id) {
  const cache = await self.caches.open('pm-chamada')
  await cache.put('/atender', new Response(id))
}

self.addEventListener('notificationclick', (evento) => {
  const { data } = evento.notification
  calar(evento.notification)
  evento.notification.close()
  if (evento.action === 'recusar') {
    evento.waitUntil(recusar(data.chamada))
    return
  }
  const destino = new URL(data?.url || '/mensagens', self.location.origin)
  if (destino.origin !== self.location.origin) return
  const pedido = evento.action === 'atender' ? pedirParaAtender(data.chamada).catch(() => {}) : null
  evento.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      await pedido
      const aberta = janelas[0]
      if (!aberta) return self.clients.openWindow(destino.href)
      // A app muda de página sozinha (sem recarregar) ao receber isto.
      aberta.postMessage({ tipo: 'pm-abrir', caminho: destino.pathname + destino.search })
      return aberta.focus()
    })(),
  )
})
