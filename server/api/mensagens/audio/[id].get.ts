import { defineEventHandler, getRequestHeader, getRouterParam, setResponseHeader, setResponseHeaders, setResponseStatus } from 'h3'
import { lerIntervalo } from '../../../lib/audio'
import { lerAudio } from '../../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../../utils/sessao'

/** Som da mensagem de voz `id`. Responde por partes (`Range`): sem isso o Safari não o toca. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const { bytes, tipo } = await comErroHttp(() => lerAudio(utilizador, getRouterParam(evento, 'id')))
  const intervalo = lerIntervalo(getRequestHeader(evento, 'range'), bytes.length)
  // Sem cópia no browser: uma mensagem apagada para todos deixa logo de tocar.
  setResponseHeaders(evento, { 'content-type': tipo, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' })
  if (intervalo === 'invalido') {
    setResponseHeader(evento, 'content-range', `bytes */${bytes.length}`)
    setResponseStatus(evento, 416)
    return ''
  }
  if (!intervalo) return Buffer.from(bytes)
  setResponseStatus(evento, 206)
  setResponseHeader(evento, 'content-range', `bytes ${intervalo.de}-${intervalo.ate}/${bytes.length}`)
  return Buffer.from(bytes.subarray(intervalo.de, intervalo.ate + 1))
})
