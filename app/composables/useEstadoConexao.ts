import { CHAVE_ONLINE } from '~/utils/chaves'

/** Estado da ligação à internet (sem internet a app fica só de leitura). */
export function useEstadoConexao() {
  const online = useState(CHAVE_ONLINE, () => true)
  const offline = computed(() => !online.value)
  return { online, offline }
}
