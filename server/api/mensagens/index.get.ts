import { defineEventHandler } from 'h3'
import { listarConversas } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Conversas da conta (última mensagem e n.º por ler). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  return comErroHttp(() => listarConversas(utilizador))
})
