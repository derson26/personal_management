import { defineEventHandler, readBody } from 'h3'
import { terminarSessaoPorId } from '../../../lib/contas'
import { exigirSessao } from '../../../utils/sessao'

/** Termina a sessão de outro dispositivo desta conta. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await terminarSessaoPorId(utilizador.id, Number(corpo.id))
  return { ok: true }
})
