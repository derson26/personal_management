import { defineEventHandler, readBody } from 'h3'
import { marcarLidas } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Marca como lidas as mensagens recebidas de `de` até à `ate`. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => marcarLidas(utilizador, corpo.de, corpo.ate))
  return { ok: true }
})
