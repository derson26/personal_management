/** Mensagens de voz: validação do ficheiro gravado no browser e resposta por partes. */
import { ErroHttp } from './erros'

export const MAX_BYTES_AUDIO = 3 * 1024 * 1024
export const MAX_DURACAO_AUDIO_MS = 2 * 60 * 1000
/** Folga: o browser demora um instante a parar no limite. */
const FOLGA_MS = 3000

/**
 * Tipo do áudio, pelos primeiros bytes (nunca pelo que o cliente diz): só os formatos
 * que o MediaRecorder grava — MP4 (Safari/Chrome), WebM (Chrome) e Ogg (Firefox).
 */
export function tipoDeAudio(bytes: Uint8Array): string | null {
  const b = Buffer.from(bytes.subarray(0, 12))
  if (b.length < 12) return null
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'audio/mp4'
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm'
  if (b.toString('latin1', 0, 4) === 'OggS') return 'audio/ogg'
  return null
}

export function validarAudio(bytes: Uint8Array | undefined, duracao: unknown): { tipo: string; duracaoMs: number } {
  if (bytes && bytes.length > MAX_BYTES_AUDIO) throw new ErroHttp(413, 'A mensagem de voz é demasiado comprida.')
  const tipo = bytes ? tipoDeAudio(bytes) : null
  const duracaoMs = Math.round(Number(duracao))
  if (!tipo || !Number.isFinite(duracaoMs) || duracaoMs <= 0) throw new ErroHttp(400, 'A mensagem de voz é inválida.')
  if (duracaoMs > MAX_DURACAO_AUDIO_MS + FOLGA_MS) throw new ErroHttp(413, 'A mensagem de voz é demasiado comprida.')
  return { tipo, duracaoMs: Math.min(duracaoMs, MAX_DURACAO_AUDIO_MS) }
}

/**
 * Lê o cabeçalho `Range` (um só intervalo): o Safari só toca áudio de servidores que
 * respondem por partes. `null` = tudo; `'invalido'` = 416.
 */
export function lerIntervalo(cabecalho: string | undefined, total: number): { de: number; ate: number } | null | 'invalido' {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecalho?.trim() ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const de = m[1] ? Number(m[1]) : Math.max(total - Number(m[2]), 0)
  const ate = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1
  return de > ate || de >= total ? 'invalido' : { de, ate }
}
