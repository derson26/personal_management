import { defineEventHandler, readBody } from 'h3'
import { enviarMensagem } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Envia uma mensagem: `para` é uma lista de ids ou `'todos'` (só admin). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(() => enviarMensagem(utilizador, corpo.para, corpo.texto))
})
