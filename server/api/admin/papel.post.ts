import { defineEventHandler, readBody } from 'h3'
import { definirPapel } from '../../lib/admin'
import { comErroHttp, exigirAdmin } from '../../utils/sessao'

/** Muda o papel (admin/user) da conta `id`. Só admin. */
export default defineEventHandler(async (evento) => {
  await exigirAdmin(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => definirPapel(Number(corpo.id), corpo.papel))
  return { ok: true }
})
