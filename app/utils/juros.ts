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
