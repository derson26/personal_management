import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, getRequestHeader, getRouterParam, setCookie } from 'h3'
import { DURACAO_SESSAO_MS, exigirMembro, obterSessao, type Papel, type Utilizador } from '../lib/contas'
import { ErroHttp } from '../lib/erros'

/**
 * Erro HTTP com a mensagem para o utilizador. A linha de estado do HTTP só
 * aceita ASCII (o h3 tira os acentos ao `statusMessage`), por isso a mensagem
 * completa vai também no corpo (`data.mensagem`), que é o que o cliente mostra.
 */
/** Mensagem dos erros inesperados do servidor (traduzida no cliente). */
export const ERRO_SERVIDOR = 'O servidor não conseguiu concluir o pedido. Tenta de novo dentro de momentos.'

export function erroComMensagem(statusCode: number, mensagem: string) {
  return createError({ statusCode, statusMessage: mensagem, data: { mensagem } })
}

/** Cookie da sessão: httpOnly (o JavaScript da página não o lê) e SameSite=Strict (anti-CSRF). */
export const COOKIE_SESSAO = 'pm_sessao'

function ehHttps(evento: H3Event): boolean {
  const proto = String(getRequestHeader(evento, 'x-forwarded-proto') ?? '').split(',')[0]?.trim()
  return proto === 'https' || (evento.node.req.socket as { encrypted?: boolean }).encrypted === true
}

export function definirCookieSessao(evento: H3Event, token: string): void {
  setCookie(evento, COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: ehHttps(evento),
    path: '/',
    maxAge: Math.floor(DURACAO_SESSAO_MS / 1000),
  })
}

export function apagarCookieSessao(evento: H3Event): void {
  deleteCookie(evento, COOKIE_SESSAO, { path: '/' })
}

export function lerTokenSessao(evento: H3Event): string {
  return getCookie(evento, COOKIE_SESSAO) ?? ''
}

/** Utilizador com sessão iniciada (ou 401). */
export async function exigirSessao(evento: H3Event): Promise<{ idSessao: number; utilizador: Utilizador }> {
  const sessao = await obterSessao(lerTokenSessao(evento))
  if (!sessao) throw erroComMensagem(401, 'Sessão expirada. Entra outra vez.')
  return sessao
}

/** Utilizador com sessão e password definitiva (com uma temporária só a pode mudar). */
export async function exigirContaAtiva(evento: H3Event): Promise<{ idSessao: number; utilizador: Utilizador }> {
  const sessao = await exigirSessao(evento)
  if (sessao.utilizador.passwordTemporaria) throw erroComMensagem(403, 'Muda primeiro a password temporária.')
  return sessao
}

/** Utilizador com sessão e papel `admin` (403 para os outros). */
export async function exigirAdmin(evento: H3Event): Promise<{ idSessao: number; utilizador: Utilizador }> {
  const sessao = await exigirSessao(evento)
  if (sessao.utilizador.papel !== 'admin') throw erroComMensagem(403, 'Só um admin pode fazer isto.')
  if (sessao.utilizador.passwordTemporaria) throw erroComMensagem(403, 'Muda primeiro a password temporária.')
  return sessao
}

/** Utilizador com sessão + membro do espaço do URL (`/api/espacos/:id/...`). */
export async function exigirEspaco(
  evento: H3Event,
  exigirDono = false,
): Promise<{ idEspaco: number; papel: Papel; utilizador: Utilizador; idSessao: number }> {
  const sessao = await exigirSessao(evento)
  // Com uma password temporária (dada por um admin), só pode mudá-la.
  if (sessao.utilizador.passwordTemporaria) throw erroComMensagem(403, 'Muda primeiro a password temporária.')
  const idEspaco = Number(getRouterParam(evento, 'id'))
  const papel = await comErroHttp(() => exigirMembro(idEspaco, sessao.utilizador.id, exigirDono))
  return { idEspaco, papel, ...sessao }
}

/** Converte `ErroHttp` em erro do h3 (mantém a mensagem). */
export async function comErroHttp<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (erro) {
    if (erro instanceof ErroHttp) throw erroComMensagem(erro.statusCode, erro.message)
    // Erros das regras da BD (triggers/validação) são do utilizador, não do servidor.
    if (erro instanceof Error && erro.name === 'ErroRecurso') {
      throw erroComMensagem((erro as { statusCode?: number }).statusCode ?? 400, erro.message)
    }
    // Erros já preparados pelo h3 (ex.: `createError`) passam como estão.
    if ((erro as { statusCode?: number } | null)?.statusCode) throw erro
    // Erro inesperado (ex.: a ligação ao Postgres caiu): fica no registo do servidor
    // e o utilizador recebe uma mensagem (antes chegava vazia, «erro inesperado»).
    console.error('[api] erro inesperado:', erro)
    throw erroComMensagem(500, ERRO_SERVIDOR)
  }
}
