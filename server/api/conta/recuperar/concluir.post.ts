import { defineEventHandler, readBody } from 'h3'
import { concluirRecuperacao } from '../../../lib/recuperar'
import { apagarCookieSessao, comErroHttp } from '../../../utils/sessao'

/** Define a nova password com o token do email; termina todas as sessões da conta. */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => concluirRecuperacao(corpo.token, corpo.password))
  apagarCookieSessao(evento)
  return { ok: true }
})
