import { defineEventHandler, readBody } from 'h3'
import { alterarPassword } from '../../lib/contas'
import { comErroHttp, exigirSessao } from '../../utils/sessao'

/** Muda a password e termina as sessões dos outros dispositivos. */
export default defineEventHandler(async (evento) => {
  const { utilizador, idSessao } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => alterarPassword(utilizador.id, corpo.atual, corpo.nova, idSessao))
  return { ok: true }
})
