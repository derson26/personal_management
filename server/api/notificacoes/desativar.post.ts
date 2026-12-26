import { defineEventHandler } from 'h3'
import { desativarNotificacoes } from '../../lib/notificacoes'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Desativa as notificações no dispositivo desta sessão. */
export default defineEventHandler(async (evento) => {
  const { idSessao } = await exigirContaAtiva(evento)
  await comErroHttp(() => desativarNotificacoes(idSessao))
  return { ok: true }
})
