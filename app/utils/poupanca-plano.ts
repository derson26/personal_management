/**
 * Poupança do plano: «Antes» (fotografia fixa tirada ao criar o plano),
 * «Depois» (situação atual, reativa) e a variação entre os dois.
 *
 * A poupança total é a mesma do desafio (`agruparValorBase`): contas Poupança
 * e de investimento, saldo + valor atual da carteira, na moeda do plano.
 */
import { agruparValorBase, type ContaValorBase } from './valor-base'
import { ehContaPoupancaOuInvestimento } from './dominio'

export type ContaPoupanca = ContaValorBase & { atualizado_em?: string | null }

export type PlanoPoupanca = {
  sigla_da_moeda: string
  poupanca_inicial?: number | null
  poupanca_inicial_em?: string | null
}

export type ResumoPoupancaPlano = {
  /** Fotografia ao criar o plano (null nos planos antigos). */
  antes: number | null
  antesEm: string | null
  /** Situação atual. */
  depois: number
  /** Última alteração da poupança (ou a data da fotografia, se for mais recente). */
  depoisEm: string | null
  /** depois − antes (null sem fotografia). */
  variacao: number | null
}

/** Poupança total (Poupança + investimento) numa moeda. */
export function poupancaTotal(contas: ContaValorBase[], sigla: string): number {
  return agruparValorBase(contas).find((g) => g.sigla_da_moeda === sigla)?.valor_base ?? 0
}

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

/** Data (AAAA-MM-DD HH:MM:SS) da última alteração das contas de poupança numa moeda. */
export function ultimaAlteracaoPoupanca(contas: ContaPoupanca[], sigla: string): string | null {
  let ultima: string | null = null
  for (const conta of contas) {
    if (conta.sigla_da_moeda !== sigla || !ehContaPoupancaOuInvestimento(conta) || !conta.atualizado_em) continue
    if (!ultima || conta.atualizado_em > ultima) ultima = conta.atualizado_em
  }
  return ultima
}

export function resumoPoupancaPlano(plano: PlanoPoupanca, contas: ContaPoupanca[]): ResumoPoupancaPlano {
  const antes = plano.poupanca_inicial ?? null
  const antesEm = plano.poupanca_inicial_em ?? null
  const depois = poupancaTotal(contas, plano.sigla_da_moeda)
  const alteracao = ultimaAlteracaoPoupanca(contas, plano.sigla_da_moeda)
  const depoisEm = [alteracao, antesEm].filter(Boolean).sort().pop() ?? null
  return { antes, antesEm, depois, depoisEm, variacao: antes === null ? null : depois - antes }
}

/** Seta da variação: ↑ positiva, ↓ negativa, → sem variação. */
export function setaVariacao(valor: number): string {
  if (valor > 0) return '↑'
  if (valor < 0) return '↓'
  return '→'
}
