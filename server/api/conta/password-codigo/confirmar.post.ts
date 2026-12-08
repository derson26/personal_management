import { defineEventHandler, readBody } from 'h3'
import { confirmarCodigoPassword } from '../../../lib/codigo-password'
import { comErroHttp, exigirSessao } from '../../../utils/sessao'

/** Confirma o código do email e grava a nova password (termina as outras sessões). */
export default defineEventHandler(async (evento) => {
  const { utilizador, idSessao } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => confirmarCodigoPassword(utilizador.id, corpo.codigo, corpo.nova, idSessao))
  return { ok: true }
})
