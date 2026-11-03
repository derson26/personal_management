import { obterOuRegistarConexao, registarChavePublica } from '~/composables/useConexao'
import { useSync } from '~/composables/useSync'
import {
  definirBase,
  fazerBackup,
  sincronizar as sincronizarEventos,
  obterChavePublica,
  obterChaveSync,
  importarChaveSyncPartilhada,
} from '~/db/cliente'
import { configurarContextoConexao } from '~/db/contexto-conexao'
import { obterOffsetIds } from '~/utils/base'
import { baseAcessivel } from '~/utils/desbloqueio'
import { CHAVE_DADOS_VERSAO, CHAVE_DISPOSITIVO } from '~/utils/chaves'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A sincronização é zero-knowledge (eventos cifrados): cada dispositivo escreve
 * na sua réplica local (offline-first) e a sincronização empurra/aplica os
 * eventos via `/api/sync`. Um polling leve sincroniza em segundo plano.
 */
export default defineNuxtPlugin(async () => {
  const { online, pares, codigo, dispositivo: dispositivoAtual } = useEstadoConexao()
  const { presenca, sincronizar } = useSync()

  // Injeta o estado de conexão na camada de dados (cliente.ts), em vez de a
  // camada de dados chamar `useState` diretamente.
  const versaoDados = useState<number>(CHAVE_DADOS_VERSAO, () => 0)
  configurarContextoConexao(
    () => ({ pares: pares.value, online: online.value, codigoPartilha: codigo.value }),
    () => {
      versaoDados.value += 1
    },
  )

  online.value = navigator.onLine

  // Offset de IDs: define antes de qualquer escrita para os IDs serem únicos
  // entre dispositivos (evita colisões na sincronização).
  await definirBase(obterOffsetIds())

  /** Verdadeiro se as listas de pares diferem (por id). */
  function paresDiferentes(a: { id: string }[], b: { id: string }[]): boolean {
    if (a.length !== b.length) return true
    const ids = new Set(b.map((p) => p.id))
    return a.some((p) => !ids.has(p.id))
  }

  /** Garante que a chave pública deste dispositivo está registada no servidor. */
  async function garantirChavePublica(d: { id: string; chave_publica?: string } | null) {
    if (!d) return
    try {
      const publica = await obterChavePublica()
      if (publica && d.chave_publica !== publica) await registarChavePublica(publica)
    } catch {
      // silencioso — o par pode importar a chave manualmente
    }
  }

  /** Importa uma chave de sincronização partilhada por um par (se ainda não a tivermos). */
  async function importarChavePendente(d: { chave_sync_cifrada?: string } | null) {
    if (!d?.chave_sync_cifrada) return
    try {
      if (await obterChaveSync()) return // já tem chave (lança se a base estiver bloqueada)
      await importarChaveSyncPartilhada(d.chave_sync_cifrada)
    } catch {
      // base bloqueada ou chave inválida — o poll seguinte tenta de novo
    }
  }

  async function verificarEmparelhamento() {
    const idLocal = localStorage.getItem(CHAVE_DISPOSITIVO)
    if (!idLocal) {
      pares.value = []
      return
    }
    try {
      // Regista (idempotente) e recupera os emparelhamentos perdidos num deploy
      // (o /estado também marca a presença — heartbeat).
      const { dispositivo, pares: novos } = await obterOuRegistarConexao('Dispositivo')
      pares.value = novos
      dispositivoAtual.value = dispositivo
      garantirChavePublica(dispositivo)
      importarChavePendente(dispositivo)
    } catch {
      // Mantém o último estado conhecido (não limpar: uma falha transitória não
      // deve disparar re-emparelhamentos indevidos).
    }
  }

  /** Ativa a presença do grupo (para receber sincronizações automáticas). */
  function ativarPresenca() {
    presenca()
  }

  function sincronizarAutomaticamente() {
    if (pares.value.length === 0) return
    sincronizar()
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

  // Polling leve: empurra/aplica eventos em segundo plano. Com a base ainda
  // bloqueada (PIN por introduzir) não sincroniza; o `sincronizar()` corre após
  // o desbloqueio.
  let aSincronizar = false

  async function pollSincronizacao() {
    if (!navigator.onLine || pares.value.length === 0 || aSincronizar) return
    if (!(await baseAcessivel())) return
    aSincronizar = true
    try {
      await sincronizarEventos()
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
    const id = localStorage.getItem(CHAVE_DISPOSITIVO)
    if (!id || !navigator.onLine) return
    obterOuRegistarConexao('Dispositivo')
      .then(({ dispositivo, pares: novos }) => {
        if (!dispositivo) return
        const mudou = paresDiferentes(pares.value, novos)
        pares.value = novos
        dispositivoAtual.value = dispositivo
        garantirChavePublica(dispositivo)
        importarChavePendente(dispositivo)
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
