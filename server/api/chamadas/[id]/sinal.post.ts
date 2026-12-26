import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { passarSinal } from '../../../lib/chamadas'
import { comErroHttp, exigirContaAtiva } from '../../../utils/sessao'

/** Passa um sinal WebRTC ao outro lado da chamada. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(async () => passarSinal(utilizador, getRouterParam(evento, 'id'), corpo.cliente, corpo.dados))
  return { ok: true }
})
