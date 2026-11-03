import type { DispositivoConexao } from './useConexao'
import { CHAVE_CODIGO_PARTILHA, CHAVE_DISPOSITIVO_ATUAL, CHAVE_ONLINE, CHAVE_PARES } from '~/utils/chaves'

/**
 * Estado global da ligação (partilhado entre páginas).
 *
 * `pares` é a lista de dispositivos emparelhados; `emparelhado` é verdadeiro
 * quando existe pelo menos um par; `offlineEmparelhado` é verdadeiro quando o
 * dispositivo está **emparelhado** e **sem internet** (a sincronização fica
 * em pausa, mas a escrita continua disponível offline-first).
 */
export function useEstadoConexao() {
  const online = useState(CHAVE_ONLINE, () => true)
  const pares = useState<DispositivoConexao[]>(CHAVE_PARES, () => [])
  /**
   * Este dispositivo, tal como o servidor o devolveu no último heartbeat (o
   * plugin `conexao.client.ts` é o único que faz o heartbeat; as páginas leem daqui).
   */
  const dispositivo = useState<DispositivoConexao | null>(CHAVE_DISPOSITIVO_ATUAL, () => null)
  /** Código de partilha do grupo (chave da sala de sincronização). */
  const codigo = useState<string>(CHAVE_CODIGO_PARTILHA, () => '')

  const emparelhado = computed(() => pares.value.length > 0)
  /** Emparelhado mas sem internet: a sincronização fica em pausa até voltar a ligação. */
  const offlineEmparelhado = computed(() => emparelhado.value && !online.value)

  return { online, pares, dispositivo, codigo, emparelhado, offlineEmparelhado }
}
