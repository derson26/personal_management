/**
 * Fusão de eventos de sincronização P2P.
 *
 * Recebe eventos vindos de outro dispositivo e re-executa-os localmente, sem os
 * re-registar (para não entrar em loop). Testável em Node via `ContextoBD`.
 *
 * Idempotência: os eventos podem ser re-enviados se a ligação cair a meio. Por
 * isso a fusão (a) salta eventos já aplicados (marca de água em `Sincronizacao`),
 * (b) usa `INSERT OR IGNORE` no `criar` e (c) ignora "não encontrado" no
 * `atualizar`/`remover`, para que reaplicar seja sempre inofensivo.
 */
import {
  configRecurso,
  atualizarRecurso,
  removerRecurso,
  ErroRecurso,
  type ContextoBD,
  type Linha,
} from './repositorio'
import { investir, resgatar, transferencia } from './operacoes'

/** Aplica um único evento (sem registar novo evento). */
function aplicarEvento(ctx: ContextoBD, evento: Linha): void {
  const tipo = String(evento.tipo)
  const recurso = String(evento.recurso)
  const dados = JSON.parse(String(evento.dados)) as Record<string, unknown>

  if (tipo === 'criar') {
    const config = configRecurso(recurso)
    // Insere as colunas escrevíveis + a chave (com o valor original), para
    // preservar o ID no outro dispositivo. `OR IGNORE` evita falhar/duplicar se
    // o registo já existir (re-envio).
    const colunas = config.colunas.includes(config.chave)
      ? config.colunas
      : [...config.colunas, config.chave]
    const valores = colunas.map((c) => dados[c])
    const marcadores = colunas.map(() => '?').join(', ')
    ctx.executar(
      `INSERT OR IGNORE INTO ${config.tabela} (${colunas.join(', ')}) VALUES (${marcadores})`,
      valores,
    )
    config.aposMudanca?.(ctx)
  } else if (tipo === 'atualizar') {
    try {
      atualizarRecurso(ctx, configRecurso(recurso), String(evento.chave), dados)
    } catch (erro) {
      if (!(erro instanceof ErroRecurso && erro.statusCode === 404)) throw erro
    }
  } else if (tipo === 'remover') {
    try {
      removerRecurso(ctx, configRecurso(recurso), String(evento.chave))
    } catch (erro) {
      if (!(erro instanceof ErroRecurso && erro.statusCode === 404)) throw erro
    }
  } else if (tipo === 'investir') {
    investir(ctx, dados)
  } else if (tipo === 'resgatar') {
    resgatar(ctx, dados)
  } else if (tipo === 'transferencia') {
    transferencia(ctx, dados)
  }
}

/** Aplica eventos recebidos de outro dispositivo (fusão), sem os re-registar. */
export function aplicarEventos(ctx: ContextoBD, eventos: Linha[]): void {
  const aplicadoAte = Number(
    ctx.consultar('SELECT ultimo_id_evento FROM Sincronizacao WHERE id = 1')[0]?.ultimo_id_evento ?? 0,
  )

  let maxAplicado = 0
  for (const evento of eventos) {
    const idEvento = Number(evento.id_evento)
    // Sem `id_evento` (ex.: fusão manual/testes) aplica sempre; com `id_evento`,
    // salta os já aplicados (idempotência em re-envios).
    if (Number.isFinite(idEvento) && idEvento <= aplicadoAte) continue
    aplicarEvento(ctx, evento)
    if (Number.isFinite(idEvento)) maxAplicado = Math.max(maxAplicado, idEvento)
  }

  if (maxAplicado > aplicadoAte) {
    ctx.executar('UPDATE Sincronizacao SET ultimo_id_evento = ? WHERE id = 1', [maxAplicado])
  }
}
