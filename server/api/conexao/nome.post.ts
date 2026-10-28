import { guardarNome } from '../../utils/conexoes'

export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : ''

  if (!id || !nome) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o nome.' })
  }

  try {
    await guardarNome(id, nome)
    return { ok: true }
  } catch (erro) {
    throw createError({
      statusCode: 400,
      statusMessage: erro instanceof Error ? erro.message : 'Não foi possível guardar o nome.',
    })
  }
})
