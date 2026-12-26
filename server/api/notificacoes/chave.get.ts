import { defineEventHandler } from 'h3'
import { chavesVapid } from '../../lib/notificacoes'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Chave pública com que o browser cria a subscrição. */
export default defineEventHandler(async (evento) => {
  await exigirContaAtiva(evento)
  return comErroHttp(async () => ({ chave: (await chavesVapid()).publicKey }))
})
