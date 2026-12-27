import { defineEventHandler, readBody } from 'h3'
import { pedirCodigoRegisto } from '../../../lib/registo'
import { comErroHttp } from '../../../utils/sessao'

/** Passo 1: nome, apelido e email; envia o código de confirmação para o email. */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(async () => {
    const { pedido, codigo } = await pedirCodigoRegisto(corpo, corpo.lingua)
    // Só em desenvolvimento (testes e2e): o build de produção remove este ramo.
    if (import.meta.dev && !process.env.RESEND_API_KEY) return { pedido, codigo }
    return { pedido }
  })
})
