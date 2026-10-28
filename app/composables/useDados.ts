import { listar } from '~/db/cliente'
import type { Filtros } from '~/db/cliente'
import { CHAVE_DADOS_VERSAO } from '~/utils/chaves'

/**
 * Leitura local de um recurso do CRUD (via worker), com o mesmo espírito do
 * `useFetch` que substitui: devolve `data` + `refresh` e re-executa quando os
 * filtros (refs) mudam.
 *
 * Como a fonte de dados é o worker/OPFS (só no cliente), no servidor (SSR) o
 * `data` fica `null` e o carregamento acontece após a hidratação.
 */
export function useDados<T>(recurso: string, filtros: Filtros = {}) {
  const data = shallowRef<T[] | null>(null)
  const pending = ref(false)
  const error = shallowRef<unknown>(null)

  const filtrosResolvidos = computed(() => {
    const resultado: Filtros = {}
    for (const [chave, valor] of Object.entries(filtros)) {
      resultado[chave] = unref(valor)
    }
    return resultado
  })

  async function refresh() {
    if (import.meta.server) return
    pending.value = true
    error.value = null
    try {
      data.value = (await listar(recurso, filtrosResolvidos.value)) as T[]
    } catch (e) {
      error.value = e
    } finally {
      pending.value = false
    }
  }

  if (import.meta.client) {
    const versaoDados = useState<number>(CHAVE_DADOS_VERSAO, () => 0)
    watch(filtrosResolvidos, refresh, { immediate: true })
    // Re-lê quando a sincronização substitui a BD local.
    watch(versaoDados, refresh)
  }

  return { data, refresh, pending, error }
}
