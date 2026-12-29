import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Aviso = { tag: string; data: { url: string; chamada?: string }; silent?: boolean; actions?: unknown[]; close: () => void }

const codigo = readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8')
const CHAMADA = { titulo: 'Ana', corpo: 'Está a ligar-te.', url: '/mensagens?com=3', etiqueta: 'chamada-3', chamada: 'c1', acoes: [{ action: 'atender', title: 'Atender' }] }

/** Corre o `push-sw.js` num service worker simulado. */
function criarSw({ renotify = true } = {}) {
  const ouvintes: Record<string, (e: unknown) => void> = {}
  const abertos = new Map<string, Aviso>()
  const mostrados: Aviso[] = []
  const janelas: { visibilityState: string; postMessage: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }[] = []
  const pedidos: string[] = []
  const cache = new Map<string, Response>()
  const openWindow = vi.fn()
  const estado = { aTocar: true }
  const Notification = { prototype: renotify ? { renotify: false } : {} }
  const self = {
    Notification,
    crypto: globalThis.crypto,
    location: { origin: 'https://app.pt' },
    addEventListener: (tipo: string, fn: (e: unknown) => void) => (ouvintes[tipo] = fn),
    caches: { open: async () => ({ put: async (k: string, r: Response) => void cache.set(k, r) }) },
    clients: { matchAll: async () => janelas, openWindow },
    registration: {
      showNotification: async (_: string, o: Omit<Aviso, 'close'>) => {
        const n: Aviso = { ...o, close: () => void (abertos.get(o.tag) === n && abertos.delete(o.tag)) }
        abertos.set(o.tag, n)
        mostrados.push(n)
      },
      getNotifications: async ({ tag }: { tag: string }) => [...abertos.values()].filter((n) => n.tag === tag),
    },
  }
  runInNewContext(codigo, {
    self, Response, URL, Date, Promise, Map, Set,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    fetch: async (url: string, o?: { method?: string }) => {
      pedidos.push(`${o?.method ?? 'GET'} ${url}`)
      return Response.json(estado)
    },
  })
  const disparar = (tipo: string, evento: object) => {
    let espera: Promise<unknown> = Promise.resolve()
    ouvintes[tipo]!({ ...evento, waitUntil: (p: Promise<unknown>) => (espera = p) })
    return espera
  }
  return {
    abertos, mostrados, janelas, pedidos, cache, openWindow, estado,
    push: (aviso: object) => disparar('push', { data: { json: () => aviso } }),
    clicar: (action = '') => disparar('notificationclick', { action, notification: [...abertos.values()][0] }),
    afastar: () => {
      const n = [...abertos.values()][0]!
      n.close()
      return disparar('notificationclose', { notification: n })
    },
  }
}
const passar = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('service worker: aviso de chamada', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('toca sem parar até ser atendida (também noutro dispositivo) e fecha-se', async () => {
    const sw = criarSw()
    const fim = sw.push(CHAMADA)
    await passar(12_500)
    expect(sw.mostrados).toHaveLength(4)
    expect(sw.mostrados[0]).toMatchObject({ actions: CHAMADA.acoes, requireInteraction: true, renotify: true })
    // O reenvio do servidor não duplica o toque.
    void sw.push(CHAMADA)
    await passar(0)
    expect(sw.mostrados).toHaveLength(4)
    sw.estado.aTocar = false
    await passar(4000)
    await fim
    expect(sw.abertos.size).toBe(0)
    await passar(60_000)
    expect(sw.mostrados).toHaveLength(4)
  })

  it('«não atendida» fica no lugar da que tocava', async () => {
    const sw = criarSw()
    void sw.push(CHAMADA)
    await passar(1000)
    await sw.push({ titulo: 'Ana', etiqueta: 'chamada-3' })
    sw.estado.aTocar = false
    await passar(60_000)
    expect(sw.mostrados).toHaveLength(2)
    expect(sw.abertos.get('chamada-3')!.data.chamada).toBeUndefined()
  })

  it('afastar o aviso cala a chamada', async () => {
    const sw = criarSw()
    void sw.push(CHAMADA)
    await passar(1000)
    await sw.afastar()
    await passar(20_000)
    expect(sw.mostrados).toHaveLength(1)
    await sw.push(CHAMADA)
    expect(sw.mostrados[1]).toMatchObject({ silent: true, renotify: false })
    expect(sw.mostrados[1]).not.toHaveProperty('vibrate')
  })

  it('com a app à vista toca só a app; sem renotify só os avisos do servidor', async () => {
    const visivel = criarSw()
    visivel.janelas.push({ visibilityState: 'visible', postMessage: vi.fn(), focus: vi.fn() })
    void visivel.push(CHAMADA)
    const iphone = criarSw({ renotify: false })
    void iphone.push(CHAMADA)
    await passar(10_000)
    expect(visivel.mostrados).toHaveLength(1)
    expect(iphone.mostrados).toHaveLength(1)
    void iphone.push(CHAMADA)
    await passar(0)
    expect(iphone.mostrados).toHaveLength(2)
  })

  it('Recusar não abre a app; Atender abre-a e deixa o pedido', async () => {
    const sw = criarSw()
    void sw.push(CHAMADA)
    await passar(0)
    await sw.clicar('recusar')
    expect(sw.pedidos).toEqual(['POST /api/chamadas/c1/terminar'])
    expect(sw.openWindow).not.toHaveBeenCalled()

    const outro = criarSw()
    void outro.push(CHAMADA)
    await passar(0)
    await outro.clicar('atender')
    expect(outro.openWindow).toHaveBeenCalledWith('https://app.pt/mensagens?com=3')
    expect(await outro.cache.get('/atender')!.text()).toBe('c1')
    expect(outro.abertos.size).toBe(0)
  })

  it('tocar no aviso com a app aberta mostra a chamada sem a atender', async () => {
    const sw = criarSw()
    const janela = { visibilityState: 'hidden', postMessage: vi.fn(), focus: vi.fn() }
    sw.janelas.push(janela)
    void sw.push(CHAMADA)
    await passar(0)
    await sw.clicar()
    expect(janela.postMessage).toHaveBeenCalledWith({ tipo: 'pm-abrir', caminho: '/mensagens?com=3' })
    expect(janela.focus).toHaveBeenCalled()
    expect(sw.cache.size).toBe(0)
  })
})
