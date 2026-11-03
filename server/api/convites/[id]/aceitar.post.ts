import { defineEventHandler, getRouterParam } from 'h3'
import { listarEspacos } from '../../../lib/contas'
import { aceitarConvite } from '../../../lib/partilha'
import { comErroHttp, exigirSessao } from '../../../utils/sessao'

/** Aceita um convite enviado para o email da conta. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const id = Number(getRouterParam(evento, 'id'))
  const idEspaco = await comErroHttp(() => aceitarConvite(id, utilizador.id, utilizador.email))
  return { idEspaco, espacos: await listarEspacos(utilizador.id) }
})
