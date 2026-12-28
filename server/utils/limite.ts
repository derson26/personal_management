/**
 * Limite de pedidos por IP (janela fixa, em memória).
 *
 * Protege a API contra tentativas de adivinhar passwords e contra
 * abuso (encher o armazenamento). Em memória chega para uma instância única;
 * com várias instâncias cada uma aplica o seu limite.
 */

export type RegraLimite = { maximo: number; janelaMs: number }

export function criarLimitador(agora: () => number = Date.now) {
  const contadores = new Map<string, { inicio: number; total: number }>()
  let ultimaLimpeza = agora()

  function limpar(janelaMaxMs: number): void {
    const t = agora()
    if (t - ultimaLimpeza < 60_000) return
    ultimaLimpeza = t
    for (const [chave, c] of contadores) if (t - c.inicio > janelaMaxMs) contadores.delete(chave)
  }

  /** Conta um pedido; devolve os segundos de espera se o limite foi excedido (senão 0). */
  function registar(chave: string, regra: RegraLimite): number {
    limpar(Math.max(regra.janelaMs, 10 * 60_000))
    const t = agora()
    const c = contadores.get(chave)
    if (!c || t - c.inicio >= regra.janelaMs) {
      contadores.set(chave, { inicio: t, total: 1 })
      return 0
    }
    c.total += 1
    if (c.total <= regra.maximo) return 0
    return Math.max(1, Math.ceil((c.inicio + regra.janelaMs - t) / 1000))
  }

  return { registar }
}

/**
 * Regras por rota. As rotas sensíveis (entrar/registar) têm limites
 * apertados; o resto tem folga para o polling (versão do espaço a cada poucos segundos, de
 * vários dispositivos atrás do mesmo IP).
 */
export function regraPara(caminho: string): { grupo: string; regra: RegraLimite } | null {
  if (!caminho.startsWith('/api/')) return null
  if (caminho.startsWith('/api/conta/entrar')) {
    return { grupo: 'entrar', regra: { maximo: 10, janelaMs: 10 * 60_000 } }
  }
  if (caminho.startsWith('/api/conta/recuperar')) {
    return { grupo: 'recuperar', regra: { maximo: 10, janelaMs: 60 * 60_000 } }
  }
  if (caminho.startsWith('/api/conta/enviar-pdf')) {
    return { grupo: 'email', regra: { maximo: 30, janelaMs: 60 * 60_000 } }
  }
  // Pedir o código envia um email: limite apertado. Confirmar e concluir têm folga para enganos.
  if (caminho.startsWith('/api/conta/registar/codigo')) {
    return { grupo: 'registar-codigo', regra: { maximo: 10, janelaMs: 60 * 60_000 } }
  }
  if (caminho.startsWith('/api/conta/registar')) {
    return { grupo: 'registar', regra: { maximo: 40, janelaMs: 60 * 60_000 } }
  }
  if (caminho.startsWith('/api/conta/password')) {
    return { grupo: 'password', regra: { maximo: 10, janelaMs: 60 * 60_000 } }
  }
  if (caminho.startsWith('/api/notificacoes/testar')) {
    return { grupo: 'testar-aviso', regra: { maximo: 30, janelaMs: 60 * 60_000 } }
  }
  return { grupo: 'api', regra: { maximo: 600, janelaMs: 60_000 } }
}
