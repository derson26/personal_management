/**
 * Análise integrada (`/contas/integrada`): o património total em cada moeda e a
 * conversão de tudo para uma moeda escolhida, com as taxas de câmbio que o
 * utilizador introduz (guardadas em `Taxa_Cambio`, para funcionar sem internet).
 *
 * Taxa: 1 unidade da moeda de destino vale `taxa` unidades da moeda das contas
 * (ex.: 1 GBP = 1,15 EUR). Converter: valor na moeda das contas ÷ taxa.
 */
import { ehContaInvestimento } from './dominio'

export type ContaIntegrada = {
  moeda: string
  sigla_da_moeda: string
  tipo_de_conta: string
  subtipo_de_conta: string | null
  valor: number
  valor_atual: number
}

export type TotalMoeda = {
  sigla: string
  moeda: string
  /** Saldo de todas as contas (mais a carteira nas de investimento), em cêntimos. */
  total: number
  contas: number
}

/** Total de cada moeda (saldo + carteira nas contas de investimento), por sigla. */
export function totaisPorMoeda(contas: ContaIntegrada[]): TotalMoeda[] {
  const mapa = new Map<string, TotalMoeda>()
  for (const conta of contas) {
    const linha = mapa.get(conta.sigla_da_moeda) ?? { sigla: conta.sigla_da_moeda, moeda: conta.moeda, total: 0, contas: 0 }
    linha.total += conta.valor + (ehContaInvestimento(conta) ? conta.valor_atual ?? 0 : 0)
    linha.contas += 1
    mapa.set(conta.sigla_da_moeda, linha)
  }
  return [...mapa.values()].sort((a, b) => a.sigla.localeCompare(b.sigla))
}

/** Cêntimos na moeda das contas → cêntimos na moeda de destino (1 destino = `taxa`). */
export function converter(centimos: number, taxa: number): number {
  return Math.round(centimos / taxa)
}

export type LinhaConvertida = TotalMoeda & {
  /** 1 destino = `taxa` desta moeda (1 na própria moeda de destino; null sem taxa). */
  taxa: number | null
  /** Total convertido para a moeda de destino (null sem taxa). */
  convertido: number | null
}

export type Integrada = {
  linhas: LinhaConvertida[]
  /** Soma das linhas convertidas, na moeda de destino. */
  total: number
  /** Moedas sem taxa (o total não as inclui). */
  semTaxa: string[]
}

/** Converte o total de cada moeda para `destino` e soma (património geral). */
export function integrar(totais: TotalMoeda[], destino: string, taxas: Record<string, number | null | undefined>): Integrada {
  const linhas = totais.map((linha) => {
    const taxa = linha.sigla === destino ? 1 : (taxas[linha.sigla] ?? null)
    const valida = taxa !== null && Number.isFinite(taxa) && taxa > 0
    return { ...linha, taxa: valida ? taxa : null, convertido: valida ? converter(linha.total, taxa) : null }
  })
  return {
    linhas,
    total: linhas.reduce((soma, l) => soma + (l.convertido ?? 0), 0),
    semTaxa: linhas.filter((l) => l.convertido === null).map((l) => l.sigla),
  }
}
