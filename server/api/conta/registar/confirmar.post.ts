import { defineEventHandler, readBody } from 'h3'
import { confirmarCodigoRegisto } from '../../../lib/registo'
import { comErroHttp } from '../../../utils/sessao'

/** Passo 2: confirma o email com o código recebido. */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => confirmarCodigoRegisto(corpo.pedido, corpo.codigo))
  return { ok: true }
})
