import { guardarNome } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'

export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().slice(0, 40) : ''

  if (!nome) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o nome.' })
  }

  try {
    await guardarNome(id, nome)
    return { ok: true }
  } catch (erro) {
    throw erroHttp(erro, 'Não foi possível guardar o nome.')
  }
})
