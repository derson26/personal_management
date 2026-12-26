import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { atender } from '../../../lib/chamadas'
import { comErroHttp, exigirContaAtiva } from '../../../utils/sessao'

/** Atende a chamada neste cliente. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(async () => atender(utilizador, getRouterParam(evento, 'id'), corpo.cliente))
})
