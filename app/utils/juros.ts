/** Resultado de um ano na simulação de juros compostos. */
export type LinhaJurosCompostos = {
  ano: number
  taxa: number
  juros: number
  acumulado: number
}

/**
 * Simula juros compostos: cada ano acumula sobre o valor do ano anterior.
 * O primeiro ano usa sempre `percentagemInicial` (fica bloqueado na percentagem
 * definida no desafio); os restantes usam a respetiva taxa em `taxas[i]`.
 *
 * @param base valor inicial (em cêntimos)
 * @param taxas taxas por ano (em %), uma entrada por ano
 * @param percentagemInicial percentagem do primeiro ano (do desafio)
 */
export function simularJurosCompostos(
  base: number,
  taxas: number[],
  percentagemInicial: number,
): LinhaJurosCompostos[] {
  let acumulado = base
  return taxas.map((taxa, i) => {
    const taxaEfetiva = i === 0 ? percentagemInicial : taxa
    const juros = acumulado * (taxaEfetiva / 100)
    acumulado += juros
    return {
      ano: i + 1,
      taxa: taxaEfetiva,
      juros: Math.round(juros),
      acumulado: Math.round(acumulado),
    }
  })
}

/** Ano do desafio em que o valor atual está e quanto já variou nesse ano. */
export type AnoEmCurso = {
  /** Índice (0..n-1) do ano em curso nas linhas da simulação. */
  indice: number
  /** Valor de partida desse ano: o acumulado do ano anterior (ou o valor inicial). */
  inicio: number
  /** Valor atual − valor de partida do ano (negativo se desceu abaixo dele). */
  variacao: number
}

/**
 * O ano em curso é o primeiro cujo acumulado o valor atual ainda não alcançou:
 * ao chegar ao acumulado de um ano passa-se ao seguinte (variação 0) e, se o
 * valor descer abaixo do início do ano, volta-se ao anterior. Alcançados todos,
 * fica o último ano. Devolve `null` sem linhas.
 */
export function anoEmCurso(
  linhas: LinhaJurosCompostos[],
  base: number,
  valorAtual: number,
): AnoEmCurso | null {
  if (linhas.length === 0) return null
  let indice = linhas.findIndex((l) => valorAtual < l.acumulado)
  if (indice < 0) indice = linhas.length - 1
  const inicio = indice === 0 ? base : linhas[indice - 1]!.acumulado
  return { indice, inicio, variacao: valorAtual - inicio }
}

/**
 * Progresso (0 a 1) do valor atual no caminho de um ano: do acumulado do ano
 * anterior (`inicio`) até ao acumulado deste ano.
 */
export function progressoAno(inicio: number, acumulado: number, valorAtual: number): number {
  if (valorAtual >= acumulado) return 1
  if (acumulado <= inicio) return 0
  return Math.min(1, Math.max(0, (valorAtual - inicio) / (acumulado - inicio)))
}
