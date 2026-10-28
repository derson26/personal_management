import type { DispositivoConexao } from './useConexao'
import { CHAVE_CODIGO_PARTILHA, CHAVE_ONLINE, CHAVE_PARES } from '~/utils/chaves'

/**
 * Estado global da ligação (partilhado entre páginas).
 *
 * `pares` é a lista de dispositivos emparelhados; `emparelhado` é verdadeiro
 * quando existe pelo menos um par; `somenteLeitura` é verdadeiro quando o
 * dispositivo está **emparelhado** e **sem internet**.
 */
export function useEstadoConexao() {
  const online = useState(CHAVE_ONLINE, () => true)
  const pares = useState<DispositivoConexao[]>(CHAVE_PARES, () => [])
  /** Código de partilha do grupo (chave da BD central). */
  const codigo = useState<string>(CHAVE_CODIGO_PARTILHA, () => '')

  const emparelhado = computed(() => pares.value.length > 0)
  const somenteLeitura = computed(() => emparelhado.value && !online.value)

  return { online, pares, codigo, emparelhado, somenteLeitura }
}
