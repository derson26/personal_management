import { obterEstado } from '~/composables/useConexao'
import { useSync, CHAVE_JA_SINCRONIZOU } from '~/composables/useSync'
import { definirBase, fazerBackup } from '~/db/cliente'
import { obterOffsetIds } from '~/utils/base'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A sincronização é central (base de dados no servidor, encriptada ponta-a-ponta):
 * cada dispositivo envia os seus eventos e lê os do par. A primeira sincronização
 * continua manual; depois é automática ao abrir a app / reconectar.
 */
export default defineNuxtPlugin(async () => {
  const { online, pares } = useEstadoConexao()
  const { presenca, sincronizar } = useSync()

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

  /** Ativa a presença de cada par (para receber sincronizações automáticas). */
  function ativarPresenca() {
    if (!dispositivoId) return
    for (const par of pares.value) {
      const [a, b] = [dispositivoId, par.id].sort()
      const sala = `${a}:${b}`
      const souIniciador = dispositivoId < par.id
      presenca(sala, souIniciador)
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
    verificarEmparelhamento().then(() => {
      ativarPresenca()
      sincronizarAutomaticamente()
    })
  })
  window.addEventListener('offline', () => {
    online.value = false
  })

  await verificarEmparelhamento()
  ativarPresenca()
  sincronizarAutomaticamente()

  // Backup automático em segundo plano: snapshot periódico da BD para o OPFS
  // (cópia leve do ficheiro já persistido; sem intervenção do utilizador).
  // Primeiro snapshot passado 10s, depois a cada 5 minutos.
  const agendar = () => fazerBackup().catch(() => {})
  setTimeout(() => {
    agendar()
    setInterval(agendar, 5 * 60 * 1000)
  }, 10_000)
})
