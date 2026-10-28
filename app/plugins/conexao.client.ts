import { obterOuRegistarConexao } from '~/composables/useConexao'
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

  /** Verdadeiro se as listas de pares diferem (por id). */
  function paresDiferentes(a: { id: string }[], b: { id: string }[]): boolean {
    if (a.length !== b.length) return true
    const ids = new Set(b.map((p) => p.id))
    return a.some((p) => !ids.has(p.id))
  }

  async function verificarEmparelhamento() {
    const idLocal = localStorage.getItem('pm.dispositivo')
    if (!idLocal) {
      pares.value = []
      dispositivoId = null
      return
    }
    try {
      // Regista (idempotente) e recupera os emparelhamentos perdidos num deploy
      // (o /estado também marca a presença — heartbeat).
      const { dispositivo, pares: novos } = await obterOuRegistarConexao('Dispositivo')
      dispositivoId = dispositivo?.id ?? null
      pares.value = novos
    } catch {
      // Mantém o último estado conhecido (não limpar: uma falha transitória não
      // deve disparar re-emparelhamentos indevidos).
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

  // Heartbeat de presença + recuperação pós-deploy: o `/estado` marca a
  // presença (a bola verde) e devolve os pares; se o servidor perdeu o registo
  // num deploy, re-regista com o mesmo código e re-emparelha automaticamente —
  // sem precisar de abrir a página Conexão.
  setInterval(() => {
    const id = localStorage.getItem('pm.dispositivo')
    if (!id || !navigator.onLine) return
    obterOuRegistarConexao('Dispositivo')
      .then(({ dispositivo, pares: novos }) => {
        if (!dispositivo) return
        const mudou = paresDiferentes(pares.value, novos)
        dispositivoId = dispositivo.id
        pares.value = novos
        if (mudou) {
          ativarPresenca()
          sincronizarAutomaticamente()
        }
      })
      .catch(() => {})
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
