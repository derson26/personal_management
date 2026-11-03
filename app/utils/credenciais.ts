/**
 * Credenciais do dispositivo para a API (`x-pm-id` + `x-pm-token`).
 *
 * O token é gerado no browser (32 bytes aleatórios) e fica no `localStorage`;
 * o servidor guarda só o hash. Sem o token, o ID do dispositivo não serve de
 * nada a terceiros.
 */
import { CHAVE_DISPOSITIVO, CHAVE_DISPOSITIVO_TOKEN } from './chaves'

function gerarToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Devolve o token do dispositivo, gerando-o na primeira utilização. */
export function obterTokenDispositivo(): string {
  let token = localStorage.getItem(CHAVE_DISPOSITIVO_TOKEN)
  if (!token || !/^[0-9a-f]{64}$/.test(token)) {
    token = gerarToken()
    localStorage.setItem(CHAVE_DISPOSITIVO_TOKEN, token)
  }
  return token
}

export function obterIdDispositivo(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(CHAVE_DISPOSITIVO)
}

/** Cabeçalhos de autenticação (vazio se o dispositivo ainda não tem ID). */
export function cabecalhosDispositivo(): Record<string, string> {
  const id = obterIdDispositivo()
  if (!id) return {}
  return { 'x-pm-id': id, 'x-pm-token': obterTokenDispositivo() }
}
