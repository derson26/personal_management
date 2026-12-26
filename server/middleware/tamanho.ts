import { defineEventHandler, getRequestHeader, getRequestURL } from 'h3'
import { MAX_BYTES_AUDIO } from '../lib/audio'
import { MAX_BYTES_ESPACO } from '../lib/espaco'
import { erroComMensagem } from '../utils/sessao'

const LIMITE_GERAL = 256 * 1024

/**
 * Recusa corpos de pedido demasiado grandes em `/api/*` antes de os ler (o
 * `readBody` lê tudo para memória). Importar/restaurar uma base tem folga para
 * o ficheiro SQLite e as mensagens de voz para o som; as restantes rotas só recebem campos pequenos.
 */
export default defineEventHandler((evento) => {
  const metodo = evento.method
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return
  const caminho = getRequestURL(evento).pathname
  if (!caminho.startsWith('/api/')) return

  const limite = /^\/api\/espacos\/\d+\/importar$/.test(caminho)
    ? MAX_BYTES_ESPACO
    : caminho === '/api/mensagens/voz'
      ? MAX_BYTES_AUDIO
      : LIMITE_GERAL
  const comprimento = getRequestHeader(evento, 'content-length')
  if (comprimento === undefined) {
    // Sem Content-Length (ex.: chunked) não dá para saber o tamanho antes de ler.
    if (getRequestHeader(evento, 'transfer-encoding')) {
      throw erroComMensagem(411, 'Pedido sem tamanho.')
    }
    return
  }
  const bytes = Number(comprimento)
  if (!Number.isFinite(bytes) || bytes > limite) {
    throw erroComMensagem(413, 'Pedido demasiado grande.')
  }
})
