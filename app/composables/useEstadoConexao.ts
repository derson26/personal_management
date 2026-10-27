import type { DispositivoConexao } from './useConexao'

/**
 * Estado global da ligação (partilhado entre páginas).
 *
 * `pares` é a lista de dispositivos emparelhados; `emparelhado` é verdadeiro
 * quando existe pelo menos um par; `somenteLeitura` é verdadeiro quando o
 * dispositivo está **emparelhado** e **sem internet**.
 */
export function useEstadoConexao() {
  const online = useState('pm.online', () => true)
  const pares = useState<DispositivoConexao[]>('pm.pares', () => [])

  const emparelhado = computed(() => pares.value.length > 0)
  const somenteLeitura = computed(() => emparelhado.value && !online.value)

  return { online, pares, emparelhado, somenteLeitura }
}
