/**
 * Fusão de eventos de sincronização P2P.
 *
 * Recebe eventos vindos de outro dispositivo e re-executa-os localmente. Cada
 * evento tem um `id_evento` globalmente único (offset por dispositivo), por isso:
 * - eventos já aplicados são ignorados (idempotência);
 * - eventos recebidos são re-registados no `Evento` local para serem
 *   **encaminhados** aos outros pares (topologia em estrela / multi-dispositivo).
 *
 * Testável em Node via `ContextoBD`.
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

/** Aplica a mutação de um único evento. */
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

/** Aplica eventos recebidos de outro dispositivo e encaminha-os (fusão). */
export function aplicarEventos(ctx: ContextoBD, eventos: Linha[]): number {
  let aplicados = 0
  for (const evento of eventos) {
    const idEvento = Number(evento.id_evento)

    // Sem `id_evento` (fusão manual/testes): aplica sem dedup nem registo.
    if (!Number.isFinite(idEvento)) {
      aplicarEvento(ctx, evento)
      aplicados += 1
      continue
    }

    // Idempotência: se já temos este evento, salta (já foi aplicado).
    const jaExiste =
      ctx.consultar('SELECT 1 AS x FROM Evento WHERE id_evento = ?', [idEvento]).length > 0
    if (jaExiste) continue

    aplicarEvento(ctx, evento)

    // Regista o evento localmente para o encaminhar aos restantes pares.
    ctx.executar(
      'INSERT INTO Evento (id_evento, tipo, recurso, chave, dados) VALUES (?, ?, ?, ?, ?)',
      [
        idEvento,
        String(evento.tipo),
        String(evento.recurso),
        evento.chave != null ? String(evento.chave) : null,
        String(evento.dados ?? '{}'),
      ],
    )
    aplicados += 1
  }
  return aplicados
}
