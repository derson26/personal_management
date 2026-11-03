import { defineEventHandler, readBody } from 'h3'
import { criarEspaco, listarEspacos } from '../../lib/contas'
import { comErroHttp, exigirSessao } from '../../utils/sessao'

/** Cria um espaço novo (vazio), de que o utilizador é dono. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  const id = await comErroHttp(() => criarEspaco(corpo.nome, utilizador.id))
  return { id, espacos: await listarEspacos(utilizador.id) }
})
