/**
 * Fusão de eventos de sincronização P2P.
 *
 * Recebe eventos vindos de outro dispositivo e re-executa-os localmente, sem os
 * re-registar (para não entrar em loop). Testável em Node via `ContextoBD`.
 */
import {
  configRecurso,
  atualizarRecurso,
  removerRecurso,
  type ContextoBD,
  type Linha,
} from './repositorio'
import { investir, resgatar, transferencia } from './operacoes'

/** Aplica eventos recebidos de outro dispositivo (fusão), sem os re-registar. */
export function aplicarEventos(ctx: ContextoBD, eventos: Linha[]): void {
  for (const evento of eventos) {
    const tipo = String(evento.tipo)
    const recurso = String(evento.recurso)
    const dados = JSON.parse(String(evento.dados)) as Record<string, unknown>

    if (tipo === 'criar') {
      const config = configRecurso(recurso)
      // Insere as colunas escrevíveis + a chave (com o valor original), para
      // preservar o ID no outro dispositivo.
      const colunas = config.colunas.includes(config.chave)
        ? config.colunas
        : [...config.colunas, config.chave]
      const valores = colunas.map((c) => dados[c])
      const marcadores = colunas.map(() => '?').join(', ')
      ctx.executar(
        `INSERT INTO ${config.tabela} (${colunas.join(', ')}) VALUES (${marcadores})`,
        valores,
      )
      config.aposMudanca?.(ctx)
    } else if (tipo === 'atualizar') {
      atualizarRecurso(ctx, configRecurso(recurso), String(evento.chave), dados)
    } else if (tipo === 'remover') {
      removerRecurso(ctx, configRecurso(recurso), String(evento.chave))
    } else if (tipo === 'investir') {
      investir(ctx, dados)
    } else if (tipo === 'resgatar') {
      resgatar(ctx, dados)
    } else if (tipo === 'transferencia') {
      transferencia(ctx, dados)
    }
  }
}
