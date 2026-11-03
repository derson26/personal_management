/**
 * Identidade de IDs deste dispositivo (client-side).
 *
 * A `base` é um número aleatório persistido no `localStorage`; o offset de IDs
 * (`base * ESPACAMENTO`) é enviado ao worker antes de qualquer escrita, para que
 * os IDs sejam únicos entre dispositivos.
 */
import { baseParaIds } from '~/db/ids'
import { CHAVE_BASE } from './chaves'

/** Obtém (ou gera e guarda) a base deste dispositivo. */
export function obterOuGerarBase(): number {
  if (typeof localStorage === 'undefined') return 0
  const existente = localStorage.getItem(CHAVE_BASE)
  if (existente) return Number(existente)

  // 30 bits de entropia -> 0..999 999 999; a probabilidade de colisão entre dois
  // dispositivos é desprezável (~1 em 10^9).
  const aleatoria = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000_000
  localStorage.setItem(CHAVE_BASE, String(aleatoria))
  return aleatoria
}

/** O offset de IDs (primeiro ID) deste dispositivo. */
export function obterOffsetIds(): number {
  return baseParaIds(obterOuGerarBase())
}
