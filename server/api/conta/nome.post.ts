import { defineEventHandler, readBody } from 'h3'
import { atualizarNome } from '../../lib/contas'
import { comErroHttp, exigirSessao } from '../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => atualizarNome(utilizador.id, corpo.nome))
  return { ok: true }
})
