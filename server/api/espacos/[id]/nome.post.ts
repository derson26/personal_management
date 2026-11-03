import { defineEventHandler, readBody } from 'h3'
import { renomearEspaco } from '../../../lib/contas'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento, true)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => renomearEspaco(idEspaco, corpo.nome))
  return { ok: true }
})
