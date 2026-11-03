import { emparelhar } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'
import { convites, TAMANHO_CONVITE } from '../../utils/convites'

/**
 * Emparelha o dispositivo autenticado com quem gerou o convite. Exige um
 * código de convite válido (uso único, com validade): o ID de um dispositivo
 * já não chega para entrar no seu grupo.
 */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const convite = typeof corpo.convite === 'string' ? corpo.convite.replace(/[\s-]/g, '').toUpperCase() : ''

  if (convite.length !== TAMANHO_CONVITE) {
    throw createError({ statusCode: 400, statusMessage: 'Código de emparelhamento inválido ou expirado.' })
  }

  const anfitriao = convites.consumir(convite)
  if (!anfitriao) {
    throw createError({ statusCode: 400, statusMessage: 'Código de emparelhamento inválido ou expirado.' })
  }

  try {
    return { par: await emparelhar(id, anfitriao) }
  } catch (erro) {
    throw erroHttp(erro, 'Não foi possível emparelhar.')
  }
})
