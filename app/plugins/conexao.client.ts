import { marcarPresenca, obterEstado } from '~/composables/useConexao'
import { useSync, CHAVE_JA_SINCRONIZOU } from '~/composables/useSync'
import { definirBase, fazerBackup, obterVersao, sincronizarReplica } from '~/db/cliente'
import { obterOffsetIds } from '~/utils/base'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A sincronização é central (base de dados no servidor): cada dispositivo tem
 * uma réplica no browser e escreve no servidor quando emparelhado + online.
 * Um polling leve verifica a versão da BD central e sincroniza em segundo plano
 * quando há alterações — sem precisar de refresh manual.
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

  // Polling leve: verifica a versão da BD central periodicamente e sincroniza
  // em segundo plano quando muda — o outro browser recebe as alterações sem refresh.
  const versaoConhecida = new Map<string, number>()
  let aSincronizar = false

  async function pollSincronizacao() {
    // Re-lê o ID do dispositivo a cada poll (pode ter sido registado depois do
    // arranque do plugin) e usa o estado reativo `pares`.
    const id = localStorage.getItem('pm.dispositivo')
    if (!id || !navigator.onLine || pares.value.length === 0 || aSincronizar) return
    aSincronizar = true
    try {
      for (const par of pares.value) {
        const [a, b] = [id, par.id].sort()
        const sala = `${a}:${b}`
        const versao = await obterVersao(sala)
        if (versao !== (versaoConhecida.get(sala) ?? 0)) {
          versaoConhecida.set(sala, versao)
          await sincronizarReplica(sala)
        }
      }
    } catch {
      // silencioso (o próximo poll tenta de novo)
    } finally {
      aSincronizar = false
    }
  }

  setInterval(pollSincronizacao, 5_000)

  // Heartbeat de presença: marca este dispositivo como online no servidor para
  // os pares verem a bola verde. O servidor considera-o offline após o limiar
  // (LIMIAR_PRESENCA_MS) sem heartbeats.
  setInterval(() => {
    const id = localStorage.getItem('pm.dispositivo')
    if (!id || !navigator.onLine) return
    marcarPresenca(id).catch(() => {})
  }, 5_000)

  // Backup automático em segundo plano: snapshot periódico da BD para o OPFS
  // (cópia leve do ficheiro já persistido; sem intervenção do utilizador).
  // Primeiro snapshot passado 10s, depois a cada 5 minutos.
  const agendar = () => fazerBackup().catch(() => {})
  setTimeout(() => {
    agendar()
    setInterval(agendar, 5 * 60 * 1000)
  }, 10_000)
})
