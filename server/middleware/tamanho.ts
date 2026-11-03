import { createError, defineEventHandler, getRequestHeader, getRequestURL } from 'h3'
import { LIMITES_SYNC } from '../utils/limites-sync'

/** Margem para o JSON à volta dos payloads (ids, chaves, aspas). */
const LIMITE_SYNC = LIMITES_SYNC.eventosPorPedido * (LIMITES_SYNC.bytesPayload + 128) + 4096
const LIMITE_GERAL = 64 * 1024

/**
 * Recusa corpos de pedido demasiado grandes em `/api/*` antes de os ler (o
 * `readBody` lê tudo para memória). O `/api/sync` tem folga para um lote de
 * eventos; as restantes rotas só recebem campos pequenos.
 */
export default defineEventHandler((evento) => {
  const metodo = evento.method
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return
  const caminho = getRequestURL(evento).pathname
  if (!caminho.startsWith('/api/')) return

  const limite = caminho.startsWith('/api/sync') ? LIMITE_SYNC : LIMITE_GERAL
  const comprimento = getRequestHeader(evento, 'content-length')
  if (comprimento === undefined) {
    // Sem Content-Length (ex.: chunked) não dá para saber o tamanho antes de ler.
    if (getRequestHeader(evento, 'transfer-encoding')) {
      throw createError({ statusCode: 411, statusMessage: 'Pedido sem tamanho.' })
    }
    return
  }
  const bytes = Number(comprimento)
  if (!Number.isFinite(bytes) || bytes > limite) {
    throw createError({ statusCode: 413, statusMessage: 'Pedido demasiado grande.' })
  }
})
