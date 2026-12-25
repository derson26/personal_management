import { defineEventHandler } from 'h3'
import { espacoAtualDaConta, listarEspacos } from '../../lib/contas'
import { convitesPendentes } from '../../lib/partilha'
import { exigirSessao } from '../../utils/sessao'

/** Utilizador da sessão, os seus espaços, o último escolhido e os convites que tem por aceitar. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  return {
    utilizador,
    espacos: await listarEspacos(utilizador.id),
    espacoAtual: await espacoAtualDaConta(utilizador.id),
    convites: await convitesPendentes(utilizador.email),
  }
})
