import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { definirPapel } from '../../../../lib/admin'
import { comErroHttp, exigirAdmin } from '../../../../utils/sessao'

/** Muda o papel (admin/user) de uma conta. Só admin. */
export default defineEventHandler(async (evento) => {
  await exigirAdmin(evento)
  const id = Number(getRouterParam(evento, 'id'))
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => definirPapel(id, corpo.papel))
  return { ok: true }
})
