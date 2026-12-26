import { defineEventHandler, getQuery, readRawBody } from 'h3'
import { enviarVoz } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Envia uma mensagem de voz: o corpo é o som; `?para=1,2` (ou `todos`, só admin) e `?duracao=<ms>`. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const { para, duracao } = getQuery(evento)
  const bytes = await readRawBody(evento, false)
  const destino = para === 'todos' ? 'todos' : String(para ?? '').split(',').filter(Boolean)
  return comErroHttp(() => enviarVoz(utilizador, destino, bytes && new Uint8Array(bytes), duracao))
})
