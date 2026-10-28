import { desemparelhar } from '../../utils/conexoes'

export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const codigo = typeof corpo.codigo === 'string' ? corpo.codigo.trim().toUpperCase() : ''

  if (!id || !codigo) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o teu código e o código do par.' })
  }

  try {
    await desemparelhar(id, codigo)
    return { ok: true }
  } catch (erro) {
    throw createError({
      statusCode: 400,
      statusMessage: erro instanceof Error ? erro.message : 'Não foi possível desemparelhar.',
    })
  }
})
