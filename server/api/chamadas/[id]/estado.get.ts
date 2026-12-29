import { defineEventHandler, getRouterParam } from 'h3'
import { estaATocar } from '../../../lib/chamadas'
import { exigirContaAtiva } from '../../../utils/sessao'

/** O service worker pergunta se ainda deve tocar (`public/push-sw.js`). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  return { aTocar: estaATocar(utilizador, getRouterParam(evento, 'id')) }
})
