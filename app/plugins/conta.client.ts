import { aoMudarDados, atualizarFotografia, obterEspacoAtual } from '~/db/cliente'
import { CHAVE_DADOS_VERSAO, CHAVE_ONLINE } from '~/utils/chaves'

/** De quanto em quanto tempo se verifica se o espaço mudou (por outro membro ou dispositivo). */
const INTERVALO_VERIFICAR_MS = 15_000
const INTERVALO_CONTA_MS = 60_000

/**
 * Arranque da conta e atualização da fotografia.
 *
 * 1. Abre a conta e a fotografia guardadas neste dispositivo (a app mostra os
 *    dados de imediato, também sem internet).
 * 2. Com internet, confirma a sessão no servidor e descarrega a fotografia mais
 *    recente.
 * 3. Enquanto a app está aberta e visível, verifica de vez em quando se o
 *    espaço mudou (escritas de outros membros ou dispositivos).
 */
export default defineNuxtPlugin(async () => {
  const online = useState(CHAVE_ONLINE, () => true)
  const versaoDados = useState<number>(CHAVE_DADOS_VERSAO, () => 0)
  const { carregarLocal, atualizarConta, escolherEspaco, conta } = useConta()

  // As páginas re-leem quando a fotografia muda.
  aoMudarDados(() => {
    versaoDados.value += 1
  })

  online.value = navigator.onLine
  carregarLocal()
  if (conta.value) await escolherEspaco()
  if (navigator.onLine && (await atualizarConta()) && conta.value && obterEspacoAtual() == null) {
    await escolherEspaco()
  }

  async function verificar() {
    if (!navigator.onLine || document.visibilityState !== 'visible' || obterEspacoAtual() == null) return
    try {
      await atualizarFotografia()
    } catch {
      // sem rede ou sessão expirada: tenta no próximo ciclo
    }
  }

  window.addEventListener('online', () => {
    online.value = true
    atualizarConta().then(verificar)
  })
  window.addEventListener('offline', () => {
    online.value = false
  })
  document.addEventListener('visibilitychange', verificar)
  setInterval(verificar, INTERVALO_VERIFICAR_MS)
  setInterval(() => {
    if (navigator.onLine && conta.value) atualizarConta()
  }, INTERVALO_CONTA_MS)
})
