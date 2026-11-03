import { defineEventHandler } from 'h3'
import { terminarSessao } from '../../lib/contas'
import { apagarCookieSessao, lerTokenSessao } from '../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const token = lerTokenSessao(evento)
  if (token) await terminarSessao(token)
  apagarCookieSessao(evento)
  return { ok: true }
})
