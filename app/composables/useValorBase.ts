import { agruparValorBase } from '~/utils/valor-base'
import type { Conta, ValorBasePorMoeda } from '~/types/dominio'

/**
 * Base de cálculo (poupança + investimento) agrupada por moeda, calculada
 * localmente a partir das contas (sem pedido ao servidor).
 */
export function useValorBase() {
  const { data: contas } = useDados<Conta>('contas')
  const { mapa: reservado } = useReservado()
  const moedas = computed<ValorBasePorMoeda[]>(() => agruparValorBase(contas.value ?? [], reservado.value))

  return { moedas }
}
