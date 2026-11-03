import { autenticar } from '../../utils/autenticacao'
import { convites } from '../../utils/convites'

/**
 * Gera um código de convite (uso único, válido 10 minutos) para outro
 * dispositivo entrar no grupo deste. É a forma de consentir o emparelhamento.
 */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  return convites.criar(id)
})
