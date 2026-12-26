import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import { lerConversa } from '../../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../../utils/sessao'

/** Mensagens da conversa com a conta `id` (as `limite` mais recentes). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const { limite } = getQuery(evento)
  return comErroHttp(() => lerConversa(utilizador, getRouterParam(evento, 'id'), limite))
})
