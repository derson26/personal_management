/**
 * Dinheiro reservado pelas transferências pendentes: até serem efetuadas ou
 * eliminadas, o valor e a taxa continuam no saldo da conta de origem, mas já não
 * contam para o saldo **disponível** (senão podia usar-se duas vezes). O servidor
 * aplica a mesma conta em `app/db/reservas.ts`.
 */
import type { TransferenciaPendente } from '~/types/dominio'

type Pendente = Pick<TransferenciaPendente, 'id_pendente' | 'id_conta_origem' | 'valor' | 'taxa'>

/** Total reservado (cêntimos) por conta de origem; `exceto` = a pendente em edição. */
export function reservadoPorConta(
  pendentes: Pendente[] | null | undefined,
  exceto: number | null = null,
): Map<number, number> {
  const mapa = new Map<number, number>()
  for (const p of pendentes ?? []) {
    if (p.id_pendente === exceto) continue
    mapa.set(p.id_conta_origem, (mapa.get(p.id_conta_origem) ?? 0) + p.valor + p.taxa)
  }
  return mapa
}
