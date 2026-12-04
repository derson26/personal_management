/**
 * Câmbios do utilizador (tabela `Taxa_Cambio`, recurso `taxas-cambio`): cada
 * linha diz «1 `sigla_destino` = `valor` `sigla_moeda`». Servem a página
 * `/cambios`, a Análise integrada, as transferências entre moedas e a moeda das
 * ações. Um par pode estar guardado num sentido ou no outro: `procurarCambio`
 * procura os dois (no inverso, a taxa é 1 ÷ valor).
 */
import type { TaxaCambio } from '~/types/dominio'

export type CambioEncontrado = {
  /** Quanto vale 1 `de` em `para`. */
  taxa: number
  /** Linha guardada (no sentido pedido ou no inverso). */
  linha: TaxaCambio
  /** A linha está guardada no sentido inverso (`para` → `de`). */
  invertida: boolean
}

type LinhaCambio = Pick<TaxaCambio, 'sigla_destino' | 'sigla_moeda' | 'valor'>

/** Câmbio guardado de `de` para `para` (num sentido ou no outro), ou `null`. */
export function procurarCambio<T extends LinhaCambio>(
  taxas: readonly T[] | null | undefined,
  de: string,
  para: string,
): { taxa: number; linha: T; invertida: boolean } | null {
  if (!de || !para || de === para) return null
  const lista = taxas ?? []
  const direta = lista.find((l) => l.sigla_destino === de && l.sigla_moeda === para && l.valor > 0)
  if (direta) return { taxa: direta.valor, linha: direta, invertida: false }
  const inversa = lista.find((l) => l.sigla_destino === para && l.sigla_moeda === de && l.valor > 0)
  if (inversa) return { taxa: arredondarTaxa(1 / inversa.valor), linha: inversa, invertida: true }
  return null
}

/** Quanto vale 1 `de` em `para` segundo os câmbios guardados (`null` sem câmbio). */
export function taxaEntre(taxas: readonly LinhaCambio[] | null | undefined, de: string, para: string): number | null {
  return procurarCambio(taxas, de, para)?.taxa ?? null
}

/** Taxas com 6 casas decimais no máximo (evita 1 ÷ 0,92 = 1,0869565217…). */
export function arredondarTaxa(taxa: number): number {
  return Number(taxa.toFixed(6))
}
