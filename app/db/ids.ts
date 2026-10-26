/**
 * IDs globalmente únicos entre dispositivos (evita colisões na sincronização P2P).
 *
 * Cada dispositivo tem um `offset` (`base * ESPACAMENTO`); os IDs dos registos e
 * dos eventos ficam `offset + sequência local`. Como os offsets são disjuntos,
 * dois dispositivos nunca geram o mesmo ID.
 *
 * `ESPACAMENTO` = 1 000 000: cada dispositivo tem 1 milhão de IDs disponíveis e o
 * valor máximo (~10^15) fica dentro da precisão segura dos inteiros em JS (2^53).
 */
import type { ContextoBD } from './repositorio'

export const ESPACAMENTO = 1_000_000

/** Tabelas com chave primária AUTOINCREMENT (precisam de offset por dispositivo). */
export const TABELAS_AUTOINCREMENT = [
  'Percentagem_Plano',
  'Conta',
  'Gasto',
  'Rendimento',
  'Desafio',
  'Posicao_Investimento',
  'Movimento',
  'Seguranca',
  'Evento',
]

/** O offset (primeiro ID) deste dispositivo, dado a base persistida. */
export function baseParaIds(base: number): number {
  return base * ESPACAMENTO
}

/** Avança o `sqlite_sequence` de cada tabela AUTOINCREMENT para o offset. */
export function definirBaseIds(ctx: ContextoBD, offset: number): void {
  if (!offset) return
  for (const tabela of TABELAS_AUTOINCREMENT) {
    ctx.executar('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)', [tabela, offset])
  }
}
