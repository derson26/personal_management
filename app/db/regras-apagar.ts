/**
 * Contas e planos com movimentos não se apagam (aplicado no servidor, em cada
 * `remover` de `contas` e `planos`; o mesmo teste corre no cliente para desativar
 * o botão Apagar).
 *
 * - **Conta**: tem movimentos no extrato (como conta ou como contraparte de uma
 *   transferência), gastos, rendimentos, transferências pendentes ou ações registadas.
 * - **Plano**: tem gastos, rendimentos ou reforços (Necessidade/Lazer).
 */
import { ErroRecurso, type ContextoBD } from './repositorio'

export const ERRO_CONTA_COM_MOVIMENTOS =
  'Esta conta tem movimentos (transferências, débitos, gastos, rendimentos, ...) e não pode ser apagada.'
export const ERRO_CONTA_COM_ACOES = 'Esta conta tem ações registadas e não pode ser apagada.'
export const ERRO_PLANO_COM_MOVIMENTOS =
  'Este plano tem movimentos (gastos, rendimentos ou reforços) e não pode ser apagado.'

function existe(ctx: ContextoBD, sql: string, parametros: unknown[]): boolean {
  return ctx.consultar(`SELECT EXISTS (${sql}) AS existe`, parametros)[0]?.existe === 1
}

export function exigirContaSemMovimentos(ctx: ContextoBD, idConta: unknown): void {
  const id = Number(idConta)
  if (
    existe(ctx, 'SELECT 1 FROM Movimento WHERE id_conta = ? OR id_conta_contraparte = ?', [id, id]) ||
    existe(ctx, 'SELECT 1 FROM Gasto WHERE id_conta = ?', [id]) ||
    existe(ctx, 'SELECT 1 FROM Rendimento WHERE id_conta = ?', [id]) ||
    existe(ctx, 'SELECT 1 FROM Transferencia_Pendente WHERE id_conta_origem = ? OR id_conta_destino = ?', [id, id])
  ) {
    throw new ErroRecurso(ERRO_CONTA_COM_MOVIMENTOS)
  }
  if (existe(ctx, 'SELECT 1 FROM Posicao_Investimento WHERE id_conta = ?', [id])) {
    throw new ErroRecurso(ERRO_CONTA_COM_ACOES)
  }
}

export function exigirPlanoSemMovimentos(ctx: ContextoBD, idPlano: unknown): void {
  const id = String(idPlano)
  const doPlano = "mes_ano || '|' || sigla_da_moeda = ?"
  const temHistorico =
    ctx.consultar("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'Reforco_Plano'").length > 0
  if (
    existe(ctx, `SELECT 1 FROM Gasto WHERE ${doPlano}`, [id]) ||
    existe(ctx, `SELECT 1 FROM Rendimento WHERE ${doPlano}`, [id]) ||
    existe(
      ctx,
      `SELECT 1 FROM Percentagem_Plano WHERE ${doPlano}
         AND (COALESCE(reforco_necessidade, 0) != 0 OR COALESCE(reforco_lazer, 0) != 0 OR COALESCE(reforco_poupanca, 0) != 0)`,
      [id],
    ) ||
    (temHistorico && existe(ctx, `SELECT 1 FROM Reforco_Plano WHERE ${doPlano}`, [id]))
  ) {
    throw new ErroRecurso(ERRO_PLANO_COM_MOVIMENTOS)
  }
}
