import { defineEventHandler } from 'h3'
import { listarEspacos } from '../../lib/contas'
import { exigirSessao } from '../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  return listarEspacos(utilizador.id)
})
