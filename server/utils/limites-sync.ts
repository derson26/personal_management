/**
 * Limites da sincronização: impedem que alguém encha o disco/memória do
 * servidor ou envie dados mal formados. O servidor continua sem ver o conteúdo
 * dos eventos — só valida a forma (id numérico + payload base64 limitado).
 */
import { ErroConexao } from '../lib/dispositivo'
import type { EventoServidor } from './eventos'

function inteiroEnv(nome: string, padrao: number): number {
  const valor = Number(process.env[nome])
  return Number.isSafeInteger(valor) && valor > 0 ? valor : padrao
}

export const LIMITES_SYNC = {
  /** Eventos enviados num só pedido (o cliente envia em lotes). */
  eventosPorPedido: 200,
  /** Tamanho máximo de um payload cifrado (base64). */
  bytesPayload: 32 * 1024,
  /** Eventos devolvidos numa resposta (o cliente pede o resto a seguir). */
  eventosPorResposta: 1000,
  /** Quota por grupo (sala): número de eventos e bytes de payload. */
  eventosPorSala: inteiroEnv('PM_MAX_EVENTOS_SALA', 200_000),
  bytesPorSala: inteiroEnv('PM_MAX_BYTES_SALA', 200 * 1024 * 1024),
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** Valida a lista de eventos do pedido. Lança 400/413 se não cumprir os limites. */
export function validarEventos(valor: unknown): EventoServidor[] {
  if (valor === undefined) return []
  if (!Array.isArray(valor)) throw new ErroConexao(400, 'Eventos inválidos.')
  if (valor.length > LIMITES_SYNC.eventosPorPedido) {
    throw new ErroConexao(413, 'Demasiados eventos num só pedido.')
  }
  return valor.map((e) => {
    const id = (e as { id_evento?: unknown })?.id_evento
    const payload = (e as { payload?: unknown })?.payload
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
      throw new ErroConexao(400, 'Eventos inválidos.')
    }
    if (typeof payload !== 'string' || !BASE64.test(payload)) {
      throw new ErroConexao(400, 'Eventos inválidos.')
    }
    if (payload.length > LIMITES_SYNC.bytesPayload) {
      throw new ErroConexao(413, 'Evento demasiado grande.')
    }
    return { id_evento: id, payload }
  })
}

/**
 * Devolve os eventos com `seq > desde`, no máximo `maximo`. Se houver mais,
 * `versao` é o `seq` do último devolvido (o cliente continua a partir daí) e
 * `mais` fica a `true`.
 */
export function paginar(
  todos: EventoServidor[],
  desde: number,
  maximo = LIMITES_SYNC.eventosPorResposta,
): { eventos: EventoServidor[]; versao: number; mais: boolean } {
  const seqDe = (e: EventoServidor) => e.seq ?? e.id_evento
  const novos = todos.filter((e) => seqDe(e) > desde)
  const total = todos.reduce((max, e) => Math.max(max, seqDe(e)), 0)
  if (novos.length <= maximo) return { eventos: novos, versao: Math.max(total, desde), mais: false }
  const pagina = novos.slice(0, maximo)
  return { eventos: pagina, versao: seqDe(pagina[pagina.length - 1]!), mais: true }
}
