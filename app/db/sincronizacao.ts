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
    // Lança 404 se o registo ainda não existe — o `aplicarEventos` adia o
    // evento para depois do `criar` correspondente (evita perder a atualização
    // quando os eventos chegam fora de ordem).
    atualizarRecurso(ctx, configRecurso(recurso), String(evento.chave), dados)
  } else if (tipo === 'remover') {
    // Lança 404 se o registo ainda não existe — o `aplicarEventos` adia o
    // "remover" para depois do "criar" correspondente (chave auto-increment),
    // garantindo que o ciclo criar→remover é respeitado mesmo fora de ordem.
    removerRecurso(ctx, configRecurso(recurso), String(evento.chave))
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
  let pendentes = eventos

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

      // Idempotência: se já temos este evento, salta (já foi aplicado).
      const jaExiste =
        ctx.consultar('SELECT 1 AS x FROM Evento WHERE id_evento = ?', [idEvento]).length > 0

      // Chave natural reutilizável (ex.: planos/mes_ano): o mesmo valor pode ser
      // apagado e recriado. `criar`/`remover` aplicam-se SEMPRE em ordem de seq —
      // o mais recente vence (um "remover" antigo não apaga um "criar" recente).
      const config = configRecurso(recurso)
      const chaveNatural = config.colunas.includes(config.chave)

      if (chaveNatural && (tipo === 'criar' || tipo === 'remover')) {
        try {
          aplicarEvento(ctx, evento)
        } catch (erro) {
          if (erro instanceof ErroRecurso && erro.statusCode === 404) {
            // "remover" de um valor ainda inexistente: no-op (o "criar" vem a seguir).
          } else {
            adiados.push({ evento, erro })
            continue
          }
        }
        if (!jaExiste) {
          ctx.executar(
            'INSERT OR IGNORE INTO Evento (id_evento, tipo, recurso, chave, dados) VALUES (?, ?, ?, ?, ?)',
            [idEvento, tipo, recurso, chave, String(evento.dados ?? '{}')],
          )
          aplicados += 1
        }
        progresso = true
        continue
      }

      if (jaExiste) {
        progresso = true
        continue
      }

      try {
        aplicarEvento(ctx, evento)

        // Regista o evento localmente para o encaminhar aos restantes pares.
        ctx.executar(
          'INSERT OR IGNORE INTO Evento (id_evento, tipo, recurso, chave, dados) VALUES (?, ?, ?, ?, ?)',
          [idEvento, tipo, recurso, chave, String(evento.dados ?? '{}')],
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
          'INSERT OR IGNORE INTO Evento (id_evento, tipo, recurso, chave, dados) VALUES (?, ?, ?, ?, ?)',
          [
            Number(evento.id_evento),
            String(evento.tipo),
            String(evento.recurso),
            evento.chave != null ? String(evento.chave) : null,
            String(evento.dados ?? '{}'),
          ],
        )
      }
      break
    }

    pendentes = adiados.map(({ evento }) => evento)
  }

  return aplicados
}
