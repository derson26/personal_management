import { defineEventHandler, getRouterParam } from 'h3'
import { reporPassword } from '../../../../lib/admin'
import { comErroHttp, exigirAdmin } from '../../../../utils/sessao'

/** Dá uma password temporária a uma conta (devolvida uma única vez). Só admin. */
export default defineEventHandler(async (evento) => {
  await exigirAdmin(evento)
  const id = Number(getRouterParam(evento, 'id'))
  return comErroHttp(() => reporPassword(id))
})
