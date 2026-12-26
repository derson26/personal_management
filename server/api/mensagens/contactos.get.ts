import { defineEventHandler } from 'h3'
import { listarContactos } from '../../lib/mensagens'
import { comErroHttp, exigirContaAtiva } from '../../utils/sessao'

/** Contas a quem o admin pode escrever. Só admin. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  return comErroHttp(() => listarContactos(utilizador))
})
