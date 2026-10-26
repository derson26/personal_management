/**
 * Estado global da ligação (partilhado entre páginas).
 *
 * `somenteLeitura` é verdadeiro quando o dispositivo está **emparelhado** e
 * **sem internet** — nesse caso a escrita é desativada (só consulta).
 */
export function useEstadoConexao() {
  const online = useState('pm.online', () => true)
  const emparelhado = useState('pm.emparelhado', () => false)

  const somenteLeitura = computed(() => emparelhado.value && !online.value)

  return { online, emparelhado, somenteLeitura }
}
