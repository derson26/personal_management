import { defineEventHandler } from 'h3'
import { listarSessoes } from '../../../lib/contas'
import { exigirSessao } from '../../../utils/sessao'

/** Dispositivos com sessão iniciada nesta conta (o atual vem marcado). */
export default defineEventHandler(async (evento) => {
  const { utilizador, idSessao } = await exigirSessao(evento)
  return (await listarSessoes(utilizador.id)).map((s) => ({ ...s, atual: s.id === idSessao }))
})
