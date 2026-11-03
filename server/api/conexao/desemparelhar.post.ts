import { desemparelhar } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'

export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const codigo = typeof corpo.codigo === 'string' ? corpo.codigo.trim().toUpperCase() : ''

  if (!codigo) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o código do par.' })
  }

  try {
    await desemparelhar(id, codigo)
    return { ok: true }
  } catch (erro) {
    throw erroHttp(erro, 'Não foi possível desemparelhar.')
  }
})
