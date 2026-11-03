import { registarDispositivo } from '../../utils/conexoes'
import { ehTokenValido, hashToken } from '../../utils/codigo'
import { erroHttp } from '../../utils/autenticacao'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

/**
 * Regista (ou recupera) um dispositivo. O browser gera um token secreto e envia
 * o seu valor; o servidor guarda só o hash. A partir daí, o ID só serve a quem
 * tiver o token (cabeçalhos `x-pm-id` + `x-pm-token`).
 */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().slice(0, 40) : ''
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const token = typeof corpo.token === 'string' ? corpo.token.trim().toLowerCase() : ''

  if (!ehTokenValido(token)) {
    throw createError({ statusCode: 400, statusMessage: 'Token do dispositivo inválido.' })
  }

  try {
    return await registarDispositivo(
      nome,
      { browser: browserDoCliente(evento), pais: paisDoIp(ipDoCliente(evento)) },
      hashToken(token),
      id || undefined,
    )
  } catch (erro) {
    throw erroHttp(erro, 'Não foi possível registar o dispositivo.')
  }
})
