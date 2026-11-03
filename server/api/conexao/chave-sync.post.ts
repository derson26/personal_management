import { definirChaveSyncCifrada, estaoEmparelhados } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'

/** Blob RSA-OAEP em base64 (256–512 bytes cifrados). */
const BLOB = /^[A-Za-z0-9+/]{100,1200}={0,2}$/

/**
 * Relé da chave de sincronização cifrada: o dispositivo autenticado (que tem a
 * chave) envia-a cifrada com a chave pública de `para` (zero-knowledge — o
 * servidor guarda só o blob cifrado, que só `para` consegue decifrar).
 */
export default defineEventHandler(async (evento) => {
  const de = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const para = typeof corpo.para === 'string' ? corpo.para.trim().toUpperCase() : ''
  const chave = typeof corpo.chave === 'string' ? corpo.chave.trim() : ''

  if (!para || !BLOB.test(chave)) {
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
    throw erroHttp(erro, 'Não foi possível partilhar a chave.')
  }
})
