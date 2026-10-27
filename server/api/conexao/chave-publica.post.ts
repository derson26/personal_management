import { guardarChavePublica } from '../../utils/conexoes'

export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const chavePublica = typeof corpo.chavePublica === 'string' ? corpo.chavePublica : ''

  if (!id || !chavePublica) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o id e a chave pública.' })
  }

  try {
    guardarChavePublica(id, chavePublica)
    return { ok: true }
  } catch (erro) {
    throw createError({
      statusCode: 400,
      statusMessage: erro instanceof Error ? erro.message : 'Não foi possível guardar a chave.',
    })
  }
})
