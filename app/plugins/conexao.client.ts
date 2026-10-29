import { obterOuRegistarConexao } from '~/composables/useConexao'
import { useSync } from '~/composables/useSync'
import {
  definirBase,
  fazerBackup,
  obterVersao,
  sincronizarReplica,
  obterCodigoPartilha,
} from '~/db/cliente'
import { configurarContextoConexao } from '~/db/contexto-conexao'
import { obterOffsetIds } from '~/utils/base'
import { baseAcessivel } from '~/utils/desbloqueio'
import { CHAVE_DADOS_VERSAO, CHAVE_DISPOSITIVO } from '~/utils/chaves'

/**
 * Estado global da ligação + sincronização automática.
 *
 * A sincronização é central (base de dados no servidor): cada dispositivo tem
 * uma réplica no browser e escreve no servidor quando emparelhado + online.
 * Um polling leve verifica a versão da BD central e sincroniza em segundo plano
 * quando há alterações — sem precisar de refresh manual.
 */
export default defineNuxtPlugin(async () => {
  const { online, pares, codigo } = useEstadoConexao()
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
  // entre dispositivos (evita colisões na sincronização P2P).
  await definirBase(obterOffsetIds())

  /** Verdadeiro se as listas de pares diferem (por id). */
  function paresDiferentes(a: { id: string }[], b: { id: string }[]): boolean {
    if (a.length !== b.length) return true
    const ids = new Set(b.map((p) => p.id))
    return a.some((p) => !ids.has(p.id))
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
      const { pares: novos } = await obterOuRegistarConexao('Dispositivo')
      pares.value = novos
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

  // Polling leve: verifica a versão da BD central periodicamente e sincroniza
  // em segundo plano quando muda — o outro browser recebe as alterações sem refresh.
  const versaoConhecida = new Map<string, number>()
  let aSincronizar = false

  async function pollSincronizacao() {
    // Usa o código de partilha do grupo (todos os dispositivos emparelhados
    // partilham a mesma BD central).
    const codigo = obterCodigoPartilha()
    if (!codigo || !navigator.onLine || pares.value.length === 0 || aSincronizar) return
    // Com a base ainda bloqueada (PIN por introduzir) não sincroniza em segundo
    // plano; o `sincronizar()` corre após o desbloqueio.
    if (!(await baseAcessivel())) return
    aSincronizar = true
    try {
      const versao = await obterVersao(codigo)
      if (versao !== (versaoConhecida.get(codigo) ?? 0)) {
        versaoConhecida.set(codigo, versao)
        await sincronizarReplica(codigo)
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
    const id = localStorage.getItem(CHAVE_DISPOSITIVO)
    if (!id || !navigator.onLine) return
    obterOuRegistarConexao('Dispositivo')
      .then(({ dispositivo, pares: novos }) => {
        if (!dispositivo) return
        const mudou = paresDiferentes(pares.value, novos)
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
