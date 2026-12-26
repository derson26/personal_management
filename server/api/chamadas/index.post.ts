import { defineEventHandler, readBody } from 'h3'
import { ligar } from '../../lib/chamadas'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Liga a outra conta. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(() => ligar(utilizador, corpo.para, corpo.cliente))
})
