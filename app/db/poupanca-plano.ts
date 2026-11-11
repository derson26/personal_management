/**
 * Fotografia da poupança no momento em que um plano é criado (servidor).
 * Guarda em `Plano.poupanca_inicial` o total poupado (contas Poupança e de
 * investimento, na moeda do plano) e a data em `poupanca_inicial_em`.
 */
import { poupancaTotal } from '../utils/poupanca-plano'
import type { ContaValorBase } from '../utils/valor-base'
import type { ContextoBD } from './repositorio'

const SQL_CONTAS =
  'SELECT id_conta, nome, moeda, sigla_da_moeda, tipo_de_conta, subtipo_de_conta, valor, valor_atual FROM Conta'

export function fotografarPoupanca(ctx: ContextoBD, idPlano: string): void {
  const plano = ctx.consultar('SELECT sigla_da_moeda FROM Plano WHERE id_plano = ?', [idPlano])[0]
  if (!plano) return
  const contas = ctx.consultar(SQL_CONTAS) as unknown as ContaValorBase[]
  ctx.executar("UPDATE Plano SET poupanca_inicial = ?, poupanca_inicial_em = datetime('now') WHERE id_plano = ?", [
    poupancaTotal(contas, String(plano.sigla_da_moeda)),
    idPlano,
  ])
}
