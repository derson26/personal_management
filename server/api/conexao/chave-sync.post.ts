import { definirChaveSyncCifrada, estaoEmparelhados } from '../../utils/conexoes'

/**
 * Relé da chave de sincronização cifrada: `de` (que tem a chave) envia a chave
 * cifrada com a chave pública de `para` (zero-knowledge — o servidor guarda só o
 * blob cifrado, que só `para` consegue decifrar com a sua chave privada).
 */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const de = typeof corpo.de === 'string' ? corpo.de.trim().toUpperCase() : ''
  const para = typeof corpo.para === 'string' ? corpo.para.trim().toUpperCase() : ''
  const chave = typeof corpo.chave === 'string' ? corpo.chave.trim() : ''

  if (!de || !para || !chave) {
    throw createError({ statusCode: 400, statusMessage: 'Parâmetros em falta.' })
  }

  // Só quem já está emparelhado pode entregar a chave cifrada a `para`.
  if (!(await estaoEmparelhados(de, para))) {
    throw createError({ statusCode: 403, statusMessage: 'Dispositivos não emparelhados.' })
  }

  try {
    await definirChaveSyncCifrada(para, chave)
    return { ok: true }
  } catch (erro) {
    throw createError({
      statusCode: 400,
      statusMessage: erro instanceof Error ? erro.message : 'Não foi possível partilhar a chave.',
    })
  }
})
