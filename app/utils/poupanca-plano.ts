/**
 * Poupança atual numa moeda, usada no cartão da Poupança do plano e na
 * fotografia que o servidor tira ao criar um plano (`Plano.poupanca_inicial`).
 *
 * A poupança total é a mesma do desafio (`agruparValorBase`): contas Poupança
 * e de investimento, saldo + valor atual da carteira, na moeda do plano.
 */
import { agruparValorBase, type ContaValorBase } from './valor-base'

export type ComposicaoPoupanca = {
  /** Contas Poupança (Normal/Seguro): saldo. */
  poupanca: number
  /** Contas de investimento: saldo + valor atual da carteira. */
  investimento: number
  /** poupanca + investimento (= `poupancaTotal`). */
  total: number
}

/** Poupança atual numa moeda, separada em contas Poupança e de investimento. */
export function composicaoPoupanca(contas: ContaValorBase[], sigla: string): ComposicaoPoupanca {
  const grupo = agruparValorBase(contas).find((g) => g.sigla_da_moeda === sigla)
  const poupanca = grupo?.poupanca ?? 0
  const investimento = grupo?.investimento ?? 0
  return { poupanca, investimento, total: poupanca + investimento }
}

/** Poupança total (Poupança + investimento) numa moeda. */
export function poupancaTotal(contas: ContaValorBase[], sigla: string): number {
  return composicaoPoupanca(contas, sigla).total
}
