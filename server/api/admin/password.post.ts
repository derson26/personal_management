import { defineEventHandler, readBody } from 'h3'
import { reporPassword } from '../../lib/admin'
import { comErroHttp, exigirAdmin } from '../../utils/sessao'

/** Dá uma password temporária à conta `id` (devolvida uma única vez). Só admin. */
export default defineEventHandler(async (evento) => {
  await exigirAdmin(evento)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(() => reporPassword(Number(corpo.id)))
})
