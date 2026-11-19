/**
 * Poupança atual numa moeda, usada no cartão da Poupança do plano e na
 * fotografia que o servidor tira ao criar um plano (`Plano.poupanca_inicial`).
 *
 * A poupança total é a mesma do desafio (`agruparValorBase`): contas Poupança
 * e de investimento, saldo + valor atual da carteira, na moeda do plano.
 */
import { agruparValorBase, type ContaValorBase } from './valor-base'

export type ComposicaoPoupanca = {
  /**
   * Contas do tipo Poupança (Normal, Seguro e Poupança Investimento, esta com a
   * carteira): o «Conta Poupança» do resumo de `/contas`.
   */
  poupanca: number
  /**
   * Contas do tipo Investimento (corretoras), saldo + carteira: o «Conta Poupança
   * Investimento» do resumo de `/contas`.
   */
  investimento: number
  /** poupanca + investimento (= `poupancaTotal`, a soma do desafio). */
  total: number
}

/**
 * Poupança atual numa moeda, separada pelo **tipo de conta** (como o resumo por
 * categoria de `/contas` e a análise dos planos): contas Poupança e contas de
 * Investimento. O valor de cada conta é o do desafio (`agruparValorBase`).
 */
export function composicaoPoupanca(contas: ContaValorBase[], sigla: string): ComposicaoPoupanca {
  const grupo = agruparValorBase(contas).find((g) => g.sigla_da_moeda === sigla)
  const tipoDe = new Map(contas.map((c) => [c.id_conta, c.tipo_de_conta]))
  let poupanca = 0
  let investimento = 0
  for (const conta of grupo?.contas ?? []) {
    if (tipoDe.get(conta.id_conta) === 'Investimento') investimento += conta.base
    else poupanca += conta.base
  }
  return { poupanca, investimento, total: poupanca + investimento }
}

/** Poupança total (Poupança + investimento) numa moeda. */
export function poupancaTotal(contas: ContaValorBase[], sigla: string): number {
  return composicaoPoupanca(contas, sigla).total
}
