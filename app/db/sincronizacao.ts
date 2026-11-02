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
import { investir, resgatar, transferencia, anularTransferenciaPorId } from './operacoes'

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
    // Lança 404 se o registo ainda não existe — o `aplicarEventos` adia o
    // evento para depois do `criar` correspondente (evita perder a atualização
    // quando os eventos chegam fora de ordem).
    atualizarRecurso(ctx, configRecurso(recurso), String(evento.chave), dados)
  } else if (tipo === 'remover') {
    // A anulação de uma transferência é propagada como um "remover" do
    // pseudo-recurso `transferencias`, chaveado pelo `id_transferencia` (estável
    // entre dispositivos) — não pelo id do movimento, que é local a cada um.
    if (recurso === 'transferencias') {
      anularTransferenciaPorId(ctx, Number(evento.chave))
    } else {
      removerRecurso(ctx, configRecurso(recurso), String(evento.chave))
    }
  } else if (tipo === 'investir') {
    investir(ctx, dados)
  } else if (tipo === 'resgatar') {
    resgatar(ctx, dados)
  } else if (tipo === 'transferencia') {
    transferencia(ctx, dados)
  }
}

/**
 * Ordena os eventos por relógio lógico (`relogio`) e, em empate, por `id_evento`.
 * Esta ordem é total e determinística em todos os dispositivos, independente da
 * ordem de chegada (`seq`) ao servidor — evita que um "remover" antigo seja
 * reordenado à frente de um "criar" mais recente de outro dispositivo.
 */
function ordenarEventos(eventos: Linha[]): Linha[] {
  return [...eventos].sort((a, b) => {
    const ra = Number(a.relogio) || 0
    const rb = Number(b.relogio) || 0
    if (ra !== rb) return ra - rb
    return (Number(a.id_evento) || 0) - (Number(b.id_evento) || 0)
  })
}

/** Aplica eventos recebidos de outro dispositivo e encaminha-os (fusão). */
export function aplicarEventos(ctx: ContextoBD, eventos: Linha[]): number {
  let aplicados = 0
  let pendentes = ordenarEventos(eventos)

  // Aplica em várias passagens: um evento que depende de outro ainda não
  // aplicado (ex.: uma conta Poupança cujo `id_conta_mae` — conta à Ordem —
  // ainda não chegou) dispara uma trigger e é adiado para a passagem seguinte,
  // em vez de abortar a sincronização inteira (que ficaria presa num erro).
  while (pendentes.length > 0) {
    const adiados: { evento: Linha; erro: unknown }[] = []
    let progresso = false

    for (const evento of pendentes) {
      const idEvento = Number(evento.id_evento)
      const tipo = String(evento.tipo)
      const recurso = String(evento.recurso)
      const chave = evento.chave != null ? String(evento.chave) : null

      // Sem `id_evento` (fusão manual/testes): aplica sem dedup nem registo.
      if (!Number.isFinite(idEvento)) {
        try {
          aplicarEvento(ctx, evento)
        } catch (erro) {
          if (!(erro instanceof ErroRecurso && erro.statusCode === 404)) throw erro
        }
        aplicados += 1
        progresso = true
        continue
      }

      // Idempotência: se já temos este evento, salta (já foi aplicado). Aplica-se
      // a TODOS os recursos, incluindo os de chave natural (ex.: planos/mes_ano):
      // reaplicar um evento já conhecido era o que fazia um "remover" antigo (que
      // volta a ser entregue num re-pull após o epoch do servidor mudar) apagar em
      // cascata Gasto/Rendimento/Percentagem_Plano recriados entretanto.
      const jaExiste =
        ctx.consultar('SELECT 1 AS x FROM Evento WHERE id_evento = ?', [idEvento]).length > 0

      if (jaExiste) {
        progresso = true
        continue
      }

      try {
        aplicarEvento(ctx, evento)

        // Regista o evento localmente para o encaminhar aos restantes pares
        // (preserva o relógio lógico original para manter a ordem causal).
        ctx.executar(
          'INSERT OR IGNORE INTO Evento (id_evento, tipo, recurso, chave, dados, relogio) VALUES (?, ?, ?, ?, ?, ?)',
          [idEvento, tipo, recurso, chave, String(evento.dados ?? '{}'), Number(evento.relogio) || 0],
        )
        aplicados += 1
        progresso = true
      } catch (erro) {
        // Dependência ainda não aplicada: adia para a próxima passagem.
        adiados.push({ evento, erro })
      }
    }

    if (adiados.length === 0) break

    if (!progresso) {
      // Nenhum evento avançou: os restantes falham por um motivo que não se
      // resolve por reordenação. Se é só "registo não encontrado" (404), são
      // no-ops legítimos (o registo foi apagado/nunca existiu) — regista-os
      // para encaminhamento e segue, em vez de bloquear a sincronização.
      const erroReal = adiados.find(
        ({ erro }) => !(erro instanceof ErroRecurso && erro.statusCode === 404),
      )
      if (erroReal) {
        throw erroReal.erro instanceof Error
          ? erroReal.erro
          : new Error('Não foi possível aplicar alguns eventos de sincronização.')
      }
      for (const { evento } of adiados) {
        ctx.executar(
          'INSERT OR IGNORE INTO Evento (id_evento, tipo, recurso, chave, dados, relogio) VALUES (?, ?, ?, ?, ?, ?)',
          [
            Number(evento.id_evento),
            String(evento.tipo),
            String(evento.recurso),
            evento.chave != null ? String(evento.chave) : null,
            String(evento.dados ?? '{}'),
            Number(evento.relogio) || 0,
          ],
        )
      }
      break
    }

    pendentes = adiados.map(({ evento }) => evento)
  }

  return aplicados
}

/**
 * Recuperação a partir do histórico: reaplica os eventos `criar`/`atualizar` dos
 * recursos indicados, **ignorando** `remover`. Serve para recuperar registos que
 * uma remoção em cascata (ex.: apagar um plano apaga Gasto/Rendimento/
 * Percentagem_Plano do mês) apagou por engano durante uma sincronização.
 *
 * Idempotente: os registos que ainda existem são ignorados (`INSERT OR IGNORE`);
 * apenas os que foram apagados são recriados (e os triggers recriam os
 * movimentos derivados e reaplicam o efeito no saldo). A ordem é a do relógio
 * lógico (`relogio`, `id_evento`), por isso as dependências (plano antes das
 * percentagens/rendimentos) ficam satisfeitas.
 */
export function reconstruirHistorico(ctx: ContextoBD, recursos: string[]): number {
  const marcadores = recursos.map(() => '?').join(', ')
  const eventos = ctx.consultar(
    `SELECT id_evento, tipo, recurso, chave, dados, relogio FROM Evento
     WHERE tipo IN ('criar', 'atualizar') AND recurso IN (${marcadores})
     ORDER BY relogio, id_evento`,
    recursos,
  ) as Linha[]

  let aplicados = 0
  let pendentes = eventos

  // Várias passagens (como em `aplicarEventos`) para resolver dependências de FK.
  while (pendentes.length > 0) {
    const adiados: Linha[] = []
    let progresso = false

    for (const evento of pendentes) {
      try {
        aplicarEvento(ctx, evento)
        aplicados += 1
        progresso = true
      } catch (erro) {
        if (erro instanceof ErroRecurso && erro.statusCode === 404) {
          // Registo dependente ausente (nunca existiu / conta apagada): no-op.
          progresso = true
        } else {
          adiados.push(evento)
        }
      }
    }

    if (adiados.length === 0) break
    if (!progresso) break // evita loop infinito em erros reais (FK/trigger)
    pendentes = adiados
  }

  return aplicados
}
