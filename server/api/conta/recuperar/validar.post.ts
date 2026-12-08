import { defineEventHandler, readBody } from 'h3'
import { tokenRecuperacaoValido } from '../../../lib/recuperar'

/** O link de recuperação ainda é válido? (para mostrar logo o aviso de link expirado) */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  return { valido: await tokenRecuperacaoValido(corpo.token) }
})
