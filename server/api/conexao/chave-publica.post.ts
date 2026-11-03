import { definirChavePublica } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'

/** Base64 de uma chave SPKI RSA-2048/4096 (folga generosa, mas limitada). */
const CHAVE_PUBLICA = /^[A-Za-z0-9+/]{200,1200}={0,2}$/

/**
 * Regista a chave pública RSA (SPKI, base64) do dispositivo no servidor. É usada
 * pelos pares para cifrar a chave de sincronização quando a partilham (o servidor
 * nunca vê a chave privada, apenas esta chave pública). Só o próprio dispositivo
 * (com o seu token) a pode alterar.
 */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const chavePublica = typeof corpo.chavePublica === 'string' ? corpo.chavePublica.trim() : ''

  if (!CHAVE_PUBLICA.test(chavePublica)) {
    throw createError({ statusCode: 400, statusMessage: 'Chave pública inválida.' })
  }

  try {
    await definirChavePublica(id, chavePublica)
    return { ok: true }
  } catch (erro) {
    throw erroHttp(erro, 'Não foi possível registar a chave.')
  }
})
