/**
 * Reserva das transferências pendentes, aplicada no servidor a todas as
 * operações: o valor + taxa de cada pendente fica reservado na conta de origem e
 * nenhuma operação o pode gastar (nova transferência, também pendente,
 * levantamento, gasto, investir, apagar um depósito, ...).
 *
 * Compara o disponível (saldo − reservado) de cada conta antes e depois: só recusa
 * se ficar negativo **e** pior do que estava. Assim, efetuar uma pendente (a reserva
 * sai com o saldo) e corrigir pendentes antigas acima do saldo continua possível.
 */
import { ErroRecurso, type ContextoBD } from './repositorio'

export const ERRO_SALDO_RESERVADO =
  'Saldo disponível insuficiente: parte do saldo está reservada em transferências pendentes.'
export const ERRO_PENDENTE_SEM_SALDO =
  'O valor mais a taxa ultrapassam o saldo disponível da conta de origem.'

function disponivelDasContasComPendentes(ctx: ContextoBD): Map<number, number> {
  const linhas = ctx.consultar(
    `SELECT c.id_conta, c.valor - SUM(p.valor + p.taxa) AS disponivel
       FROM Transferencia_Pendente p JOIN Conta c ON c.id_conta = p.id_conta_origem
      GROUP BY c.id_conta`,
  ) as { id_conta: number; disponivel: number }[]
  return new Map(linhas.map((l) => [Number(l.id_conta), Number(l.disponivel)]))
}

/**
 * Corre `acao` numa transação e desfá-la se gastar dinheiro reservado.
 * `erro`: a mensagem a mostrar.
 */
export function comReservaDePendentes<T>(ctx: ContextoBD, acao: () => T, erro = ERRO_SALDO_RESERVADO): T {
  return ctx.transacao(() => {
    const saldosAntes = new Map(
      ctx.consultar('SELECT id_conta, valor FROM Conta').map((c) => [Number(c.id_conta), Number(c.valor)]),
    )
    const antes = disponivelDasContasComPendentes(ctx)
    const resultado = acao()
    for (const [id, disponivel] of disponivelDasContasComPendentes(ctx)) {
      // Sem pendentes antes, o disponível era o saldo.
      const anterior = antes.get(id) ?? saldosAntes.get(id) ?? 0
      if (disponivel < 0 && disponivel < anterior) throw new ErroRecurso(erro, 400)
    }
    return resultado
  })
}
