import { createError, defineEventHandler, getRequestHeader, getRequestURL } from 'h3'
import { MAX_BYTES_ESPACO } from '../lib/espaco'

const LIMITE_GERAL = 256 * 1024

/**
 * Recusa corpos de pedido demasiado grandes em `/api/*` antes de os ler (o
 * `readBody` lê tudo para memória). Importar/restaurar uma base tem folga para
 * o ficheiro SQLite; as restantes rotas só recebem campos pequenos.
 */
export default defineEventHandler((evento) => {
  const metodo = evento.method
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return
  const caminho = getRequestURL(evento).pathname
  if (!caminho.startsWith('/api/')) return

  const limite = /^\/api\/espacos\/\d+\/importar$/.test(caminho) ? MAX_BYTES_ESPACO : LIMITE_GERAL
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
