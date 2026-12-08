import { defineEventHandler, getRequestURL, readBody } from 'h3'
import { pedirRecuperacao } from '../../../lib/recuperar'
import { comErroHttp } from '../../../utils/sessao'

/**
 * Pede o email de recuperação da password. Responde sempre da mesma forma,
 * exista ou não uma conta com esse email. O link usa `PM_URL_APP` (a origem
 * pública da app) ou, sem ela, a origem do pedido.
 */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  const urlApp = process.env.PM_URL_APP || getRequestURL(evento).origin
  await comErroHttp(() => pedirRecuperacao(corpo.email, urlApp, corpo.lingua))
  return { ok: true }
})
