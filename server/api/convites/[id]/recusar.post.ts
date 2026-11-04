import { defineEventHandler, getRouterParam } from 'h3'
import { recusarConvite } from '../../../lib/partilha'
import { comErroHttp, exigirSessao } from '../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  await comErroHttp(() => recusarConvite(Number(getRouterParam(evento, 'id')), utilizador.email))
  return { ok: true }
})
