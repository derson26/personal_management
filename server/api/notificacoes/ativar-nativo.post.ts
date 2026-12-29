import { defineEventHandler, readBody } from 'h3'
import { ativarNativo } from '../../lib/notificacoes'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Ativa os avisos e as chamadas na app Android desta sessão. */
export default defineEventHandler(async (evento) => {
  const { idSessao } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => ativarNativo(idSessao, corpo.token, corpo.lingua))
  return { ok: true }
})
