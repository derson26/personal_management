import { defineEventHandler } from 'h3'
import { contarNaoLidas } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** N.º de mensagens por ler (badge do menu). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  return comErroHttp(async () => ({ n: await contarNaoLidas(utilizador) }))
})
