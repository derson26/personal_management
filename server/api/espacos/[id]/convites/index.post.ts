import { defineEventHandler, readBody } from 'h3'
import { criarConvite } from '../../../../lib/partilha'
import { comErroHttp, exigirEspaco } from '../../../../utils/sessao'

/** O dono convida um email para o espaço. */
export default defineEventHandler(async (evento) => {
  const { idEspaco, utilizador } = await exigirEspaco(evento, true)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(() => criarConvite(idEspaco, utilizador.id, corpo.email))
})
