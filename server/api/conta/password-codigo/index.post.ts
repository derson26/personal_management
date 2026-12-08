import { defineEventHandler, readBody } from 'h3'
import { pedirCodigoPassword } from '../../../lib/codigo-password'
import { comErroHttp, exigirSessao } from '../../../utils/sessao'

/** Envia para o email da conta o código para definir uma nova password. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => pedirCodigoPassword(utilizador.id, corpo.lingua))
  return { ok: true }
})
