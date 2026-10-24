import { agruparValorBase, type ContaValorBase } from '../utils/valor-base'

/**
 * GET /api/valor-base -> valor poupado/investido total, agrupado por moeda.
 *
 * Para cada moeda com contas Poupança/Investimento devolve:
 * - `poupanca`: saldo (`valor`) das contas Poupança "normais";
 * - `investimento`: valor total das contas de investimento (saldo líquido +
 *   valor atual);
 * - `valor_base`: a soma dos dois;
 * - `contas`: contribuição de cada conta para essa base.
 *
 * Valores em cêntimos.
 */
export default defineEventHandler(() => {
  const db = useDatabase()

  const contas = db
    .prepare(
      `SELECT id_conta, nome, moeda, sigla_da_moeda, tipo_de_conta, subtipo_de_conta, valor, valor_atual
       FROM Conta
       WHERE tipo_de_conta IN ('Poupança', 'Investimento')
       ORDER BY nome COLLATE NOCASE`,
    )
    .all() as ContaValorBase[]

  return { moedas: agruparValorBase(contas) }
})
