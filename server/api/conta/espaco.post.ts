import { defineEventHandler, readBody } from 'h3'
import { guardarEspacoAtual } from '../../lib/contas'
import { comErroHttp, exigirSessao } from '../../utils/sessao'

/** Guarda na conta o espaço escolhido (é o que abre ao entrar noutro dispositivo). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => guardarEspacoAtual(utilizador.id, Number(corpo.id)))
  return { ok: true }
})
