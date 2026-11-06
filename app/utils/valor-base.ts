import type { ContaBase, ValorBasePorMoeda } from '~/types/dominio'
import { ehContaPoupancaOuInvestimento } from './dominio'

/** Linha de conta usada para calcular a base de cálculo (poupança + investimento). */
export type ContaValorBase = {
  id_conta: number
  nome: string
  moeda: string
  sigla_da_moeda: string
  tipo_de_conta: string
  subtipo_de_conta: string | null
  valor: number
  valor_atual: number
}

/**
 * Agrupa por moeda o valor poupado/investido de cada conta.
 * - Só entram contas **Poupança** ou **Investimento** (exclui Ordem e Refeição);
 * - Poupanças "normais" (Poupança Normal / Seguro) contribuem com `valor`;
 * - Contas de investimento (tipo `Investimento` ou Poupança do subtipo
 *   `Poupança Investimento`) contribuem com `valor + valor_atual`
 *   (saldo líquido + valor atual);
 * - `liquido`: só o que está nas contas Poupança Normal (dinheiro não investido).
 *
 * Contas com contribuição zero ficam fora da lista `contas`.
 */
export function agruparValorBase(contas: ContaValorBase[]): ValorBasePorMoeda[] {
  const porMoeda = new Map<string, ValorBasePorMoeda>()

  for (const conta of contas) {
    // A base do desafio considera apenas poupança/investimento.
    if (!ehContaPoupancaOuInvestimento(conta)) continue

    const ehInvestimento =
      conta.tipo_de_conta === 'Investimento' ||
      (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
    const base = ehInvestimento ? conta.valor + conta.valor_atual : conta.valor

    let grupo = porMoeda.get(conta.sigla_da_moeda)
    if (!grupo) {
      grupo = {
        moeda: conta.moeda,
        sigla_da_moeda: conta.sigla_da_moeda,
        poupanca: 0,
        investimento: 0,
        liquido: 0,
        valor_base: 0,
        contas: [],
      }
      porMoeda.set(conta.sigla_da_moeda, grupo)
    }

    if (ehInvestimento) grupo.investimento += base
    else grupo.poupanca += base
    if (conta.subtipo_de_conta === 'Poupança Normal') grupo.liquido += conta.valor

    if (base !== 0) grupo.contas.push({ id_conta: conta.id_conta, nome: conta.nome, base } satisfies ContaBase)
  }

  return [...porMoeda.values()].map((grupo) => ({
    ...grupo,
    valor_base: grupo.poupanca + grupo.investimento,
  }))
}
