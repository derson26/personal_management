import { obterEstado } from '~/composables/useConexao'
import { useSync, CHAVE_JA_SINCRONIZOU } from '~/composables/useSync'
import { definirBase } from '~/db/cliente'
import { obterOffsetIds } from '~/utils/base'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A primeira ligação é manual (página Conexão). Depois, ao abrir a app ou ao
 * voltar a ter internet, a sincronização acontece sozinha (se já tiver
 * sincronizado antes).
 */
export default defineNuxtPlugin(async () => {
  const { online, emparelhado } = useEstadoConexao()
  const { sincronizar } = useSync()

  online.value = navigator.onLine

  // Offset de IDs: define antes de qualquer escrita para os IDs serem únicos
  // entre dispositivos (evita colisões na sincronização P2P).
  await definirBase(obterOffsetIds())

  let dispositivoId: string | null = null
  let parId: string | null = null

  async function verificarEmparelhamento() {
    const id = localStorage.getItem('pm.dispositivo')
    if (!id) {
      emparelhado.value = false
      dispositivoId = null
      parId = null
      return
    }
    dispositivoId = id
    try {
      const estado = await obterEstado(id)
      emparelhado.value = !!estado.par
      parId = estado.par?.id ?? null
    } catch {
      emparelhado.value = false
      parId = null
    }
  }

  async function sincronizarAutomaticamente() {
    const jaFeita = localStorage.getItem(CHAVE_JA_SINCRONIZOU) === 'sim'
    if (!jaFeita || !emparelhado.value || !dispositivoId || !parId) return
    const [a, b] = [dispositivoId, parId].sort()
    const sala = `${a}:${b}`
    const souIniciador = dispositivoId < parId
    sincronizar(sala, souIniciador)
  }

  window.addEventListener('online', () => {
    online.value = true
    verificarEmparelhamento().then(sincronizarAutomaticamente)
  })
  window.addEventListener('offline', () => {
    online.value = false
  })

  await verificarEmparelhamento()
  await sincronizarAutomaticamente()
})
