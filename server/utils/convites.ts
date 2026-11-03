/**
 * Convites de emparelhamento (uso único, com validade).
 *
 * Emparelhar exige o consentimento do dispositivo que já está no grupo: é ele
 * que gera um convite e o mostra ao utilizador; o outro dispositivo introduz o
 * código do convite. Sem convite válido não há emparelhamento — conhecer o ID
 * de um dispositivo deixa de chegar para entrar no seu grupo.
 *
 * Os convites vivem em memória: duram poucos minutos, por isso perdê-los num
 * restart só obriga a gerar outro.
 */
import { gerarCodigo } from './codigo'

/** 8 caracteres de 32 símbolos = 40 bits; com validade curta e limite de pedidos. */
export const TAMANHO_CONVITE = 8
export const VALIDADE_CONVITE_MS = 10 * 60 * 1000

type Convite = { dispositivo: string; expira: number }

export function criarArmazenamentoConvites(agora: () => number = Date.now) {
  const convites = new Map<string, Convite>()

  function limparExpirados(): void {
    const t = agora()
    for (const [codigo, c] of convites) if (c.expira <= t) convites.delete(codigo)
  }

  /** Cria um convite para `dispositivo` (substitui um convite anterior do mesmo dispositivo). */
  function criar(dispositivo: string): { codigo: string; expira_em: string } {
    limparExpirados()
    for (const [codigo, c] of convites) if (c.dispositivo === dispositivo) convites.delete(codigo)
    let codigo: string
    do {
      codigo = gerarCodigo(TAMANHO_CONVITE)
    } while (convites.has(codigo))
    const expira = agora() + VALIDADE_CONVITE_MS
    convites.set(codigo, { dispositivo, expira })
    return { codigo, expira_em: new Date(expira).toISOString() }
  }

  /** Consome o convite: devolve o dispositivo que o criou, ou null se inválido/expirado. */
  function consumir(codigo: string): string | null {
    limparExpirados()
    const c = convites.get(codigo)
    if (!c) return null
    convites.delete(codigo)
    return c.dispositivo
  }

  return { criar, consumir }
}

export const convites = criarArmazenamentoConvites()
