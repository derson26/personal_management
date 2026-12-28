import { defineEventHandler } from 'h3'
import { testarNotificacoes } from '../../lib/notificacoes'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Envia um aviso de teste ao dispositivo desta sessão. */
export default defineEventHandler(async (evento) => {
  const { idSessao } = await exigirContaAtiva(evento)
  await comErroHttp(() => testarNotificacoes(idSessao))
  return { ok: true }
})
