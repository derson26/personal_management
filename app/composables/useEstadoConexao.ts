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
  /** Código de partilha do grupo (chave da BD central). */
  const codigo = useState<string>('pm.codigo-partilha', () => '')

  const emparelhado = computed(() => pares.value.length > 0)
  const somenteLeitura = computed(() => emparelhado.value && !online.value)

  return { online, pares, codigo, emparelhado, somenteLeitura }
}
