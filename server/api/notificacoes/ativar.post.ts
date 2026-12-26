import { defineEventHandler, readBody } from 'h3'
import { ativarNotificacoes } from '../../lib/notificacoes'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Ativa as notificações no dispositivo desta sessão. */
export default defineEventHandler(async (evento) => {
  const { idSessao } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => ativarNotificacoes(idSessao, corpo.subscricao, corpo.lingua))
  return { ok: true }
})
