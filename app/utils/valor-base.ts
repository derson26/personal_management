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
 * - Em cada conta: `disponivel` (utilização imediata: Poupança Normal e o saldo
 *   líquido das contas de investimento; 0 na Poupança Seguro) e `carteira` (o
 *   valor atual da carteira das contas de investimento);
 * - `liquido`: a soma do `disponivel` de todas as contas (o que se pode usar já).
 * - `reservado`: por conta, o que está em transferências pendentes (sai do `disponivel`).
 *
 * Contas com contribuição zero ficam fora da lista `contas`.
 */
export function agruparValorBase(
  contas: ContaValorBase[],
  reservado: ReadonlyMap<number, number> = new Map(),
): ValorBasePorMoeda[] {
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

    // Disponível de imediato: o saldo líquido (fora da carteira) e a Poupança Normal.
    // Indisponível: o valor atual da carteira e a Poupança Seguro.
    // O que está reservado em transferências pendentes também não.
    const disponivel =
      ehInvestimento || conta.subtipo_de_conta === 'Poupança Normal'
        ? conta.valor - (reservado.get(conta.id_conta) ?? 0)
        : 0
    const carteira = ehInvestimento ? conta.valor_atual : 0
    // O valor total líquido é a soma do que está disponível em cada conta.
    grupo.liquido += disponivel

    if (base !== 0) {
      grupo.contas.push({
        id_conta: conta.id_conta,
        nome: conta.nome,
        base,
        disponivel,
        carteira,
      } satisfies ContaBase)
    }
  }

  return [...porMoeda.values()].map((grupo) => ({
    ...grupo,
    valor_base: grupo.poupanca + grupo.investimento,
  }))
}
