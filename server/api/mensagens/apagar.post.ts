import { defineEventHandler, readBody } from 'h3'
import { apagarMensagem } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Apaga a mensagem `id`: `modo` = `mim`, `todos` ou `difusao`. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => apagarMensagem(utilizador, corpo.id, corpo.modo))
  return { ok: true }
})
