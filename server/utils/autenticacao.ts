import type { H3Event } from 'h3'
import { createError, getRequestHeader } from 'h3'
import { ehTokenValido, hashToken } from './codigo'
import { ErroConexao, verificarToken } from './conexoes'

/** Cabeçalhos com a identidade do dispositivo (enviados pelo cliente em todos os pedidos). */
export const CABECALHO_ID = 'x-pm-id'
export const CABECALHO_TOKEN = 'x-pm-token'

/** Lê o ID e o token dos cabeçalhos (sem validar contra o armazenamento). */
export function lerCredenciais(evento: H3Event): { id: string; token: string } {
  const id = String(getRequestHeader(evento, CABECALHO_ID) ?? '').trim().toUpperCase()
  const token = String(getRequestHeader(evento, CABECALHO_TOKEN) ?? '').trim().toLowerCase()
  return { id, token }
}

/**
 * Autentica o dispositivo do pedido: o ID só pode ser usado por quem tem o
 * token secreto correspondente. Devolve o ID autenticado ou lança 401.
 *
 * Com `permitirInexistente`, um ID que o servidor não conhece (ex.: perdido
 * num deploy) devolve `null` em vez de falhar — o cliente re-regista-se.
 */
export async function autenticar(evento: H3Event): Promise<string>
export async function autenticar(evento: H3Event, permitirInexistente: true): Promise<string | null>
export async function autenticar(evento: H3Event, permitirInexistente = false): Promise<string | null> {
  const { id, token } = lerCredenciais(evento)
  if (!id || !ehTokenValido(token)) {
    throw createError({ statusCode: 401, statusMessage: 'Dispositivo não autenticado.' })
  }
  const resultado = await verificarToken(id, hashToken(token))
  if (resultado === 'ok') return id
  if (resultado === 'inexistente' && permitirInexistente) return null
  throw createError({ statusCode: 401, statusMessage: 'Dispositivo não autenticado.' })
}

/** Converte erros do armazenamento em erros HTTP (mantém a mensagem). */
export function erroHttp(erro: unknown, mensagemPadrao: string): Error {
  if (erro instanceof ErroConexao) {
    return createError({ statusCode: erro.statusCode, statusMessage: erro.message })
  }
  if (erro && typeof erro === 'object' && 'statusCode' in erro) return erro as unknown as Error
  return createError({ statusCode: 400, statusMessage: mensagemPadrao })
}
