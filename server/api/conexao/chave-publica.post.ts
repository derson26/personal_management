import { definirChavePublica } from '../../utils/conexoes'

/**
 * Regista a chave pública RSA (SPKI, base64) do dispositivo no servidor. É usada
 * pelos pares para cifrar a chave de sincronização quando a partilham (o servidor
 * nunca vê a chave privada, apenas esta chave pública).
 */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const chavePublica = typeof corpo.chavePublica === 'string' ? corpo.chavePublica.trim() : ''

  if (!id || !chavePublica) {
    throw createError({ statusCode: 400, statusMessage: 'Código ou chave pública em falta.' })
  }

  try {
    await definirChavePublica(id, chavePublica)
    return { ok: true }
  } catch (erro) {
    throw createError({
      statusCode: 400,
      statusMessage: erro instanceof Error ? erro.message : 'Não foi possível registar a chave.',
    })
  }
})
