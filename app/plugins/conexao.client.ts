import { obterEstado } from '~/composables/useConexao'
import { useSync, CHAVE_JA_SINCRONIZOU } from '~/composables/useSync'
import { definirBase } from '~/db/cliente'
import { obterOffsetIds } from '~/utils/base'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A primeira ligação é manual (página Conexão). Depois, ao abrir a app ou ao
 * voltar a ter internet, a sincronização acontece sozinha com **cada** par
 * (se já tiver sincronizado antes).
 */
export default defineNuxtPlugin(async () => {
  const { online, pares } = useEstadoConexao()
  const { sincronizar } = useSync()

  online.value = navigator.onLine

  // Offset de IDs: define antes de qualquer escrita para os IDs serem únicos
  // entre dispositivos (evita colisões na sincronização P2P).
  await definirBase(obterOffsetIds())

  let dispositivoId: string | null = null

  async function verificarEmparelhamento() {
    const id = localStorage.getItem('pm.dispositivo')
    if (!id) {
      pares.value = []
      dispositivoId = null
      return
    }
    dispositivoId = id
    try {
      const estado = await obterEstado(id)
      pares.value = estado.pares ?? []
    } catch {
      pares.value = []
    }
  }

  function sincronizarAutomaticamente() {
    const jaFeita = localStorage.getItem(CHAVE_JA_SINCRONIZOU) === 'sim'
    if (!jaFeita || !dispositivoId) return
    for (const par of pares.value) {
      const [a, b] = [dispositivoId, par.id].sort()
      const sala = `${a}:${b}`
      const souIniciador = dispositivoId < par.id
      sincronizar(sala, souIniciador)
    }
  }

  window.addEventListener('online', () => {
    online.value = true
    verificarEmparelhamento().then(sincronizarAutomaticamente)
  })
  window.addEventListener('offline', () => {
    online.value = false
  })

  await verificarEmparelhamento()
  sincronizarAutomaticamente()
})
