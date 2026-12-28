import type { Conta, TransferenciaPendente } from '~/types/dominio'
import { reservadoPorConta } from '~/utils/reservado'

/**
 * Saldo reservado e disponível das contas, a contar com as transferências
 * pendentes. `exceto`: a pendente em edição (a sua própria reserva não conta).
 */
export function useReservado(exceto: () => number | null | undefined = () => null) {
  const { data: pendentes } = useDados<TransferenciaPendente>('transferencias-pendentes')
  const mapa = computed(() => reservadoPorConta(pendentes.value, exceto() ?? null))
  const reservado = (idConta: number) => mapa.value.get(idConta) ?? 0
  const disponivel = (conta: Pick<Conta, 'id_conta' | 'valor'>) => conta.valor - reservado(conta.id_conta)
  return { mapa, reservado, disponivel }
}
