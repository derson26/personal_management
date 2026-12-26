import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { terminar } from '../../../lib/chamadas'
import { comErroHttp, exigirContaAtiva } from '../../../utils/sessao'

/** Desliga, cancela ou recusa a chamada. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => terminar(utilizador, getRouterParam(evento, 'id'), corpo.cliente))
  return { ok: true }
})
