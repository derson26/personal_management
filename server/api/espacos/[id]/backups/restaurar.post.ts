import { defineEventHandler, readBody } from 'h3'
import { restaurarBackup } from '../../../../lib/espaco'
import { comErroHttp, exigirEspaco } from '../../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { idEspaco, utilizador } = await exigirEspaco(evento, true)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(() => restaurarBackup(idEspaco, utilizador.id, Number(corpo.id)))
})
