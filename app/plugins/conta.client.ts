import { aoMudarDados, atualizarFotografia, obterEspacoAtual } from '~/db/cliente'
import { CHAVE_DADOS_VERSAO, CHAVE_ONLINE } from '~/utils/chaves'
import { faseProgresso } from '~/utils/progresso'

/** De quanto em quanto tempo se verifica se o espaço mudou (por outro membro ou dispositivo). */
const INTERVALO_VERIFICAR_MS = 15_000
const INTERVALO_CONTA_MS = 60_000

/**
 * Arranque da conta e atualização da fotografia.
 *
 * 1. Abre a conta e a fotografia guardadas neste dispositivo (a app mostra os
 *    dados de imediato, também sem internet). Só isto atrasa a primeira página:
 *    com fotografia guardada a app abre **sem esperar pela rede**.
 * 2. Com internet, confirma a sessão no servidor e descarrega a fotografia mais
 *    recente **em segundo plano** (os dois pedidos em paralelo); as páginas
 *    re-leem quando chega. Se a sessão expirou, volta a /entrar.
 *    Sem conta ou sem fotografia guardada (1.º arranque), espera pela rede.
 * 3. Enquanto a app está aberta e visível, verifica de vez em quando se o
 *    espaço mudou (escritas de outros membros ou dispositivos).
 */
export default defineNuxtPlugin(async (nuxtApp) => {
  const online = useState(CHAVE_ONLINE, () => true)
  const versaoDados = useState<number>(CHAVE_DADOS_VERSAO, () => 0)
  const { carregarLocal, atualizarConta, escolherEspaco, conta } = useConta()

  // As páginas re-leem quando a fotografia muda.
  aoMudarDados(() => {
    versaoDados.value += 1
  })

  online.value = navigator.onLine
  const tinhaConta = carregarLocal()
  // A sessão é confirmada em paralelo com a abertura da fotografia local.
  const pedidoConta: Promise<boolean> = navigator.onLine ? atualizarConta() : Promise.resolve(tinhaConta)

  if (conta.value) await escolherEspaco(undefined, { esperarRede: false, progresso: [10, 95] })

  if (!tinhaConta || obterEspacoAtual() == null) {
    // Sem conta guardada (ou sem espaço): precisa da resposta do servidor.
    faseProgresso(10, 40)
    if ((await pedidoConta) && conta.value && obterEspacoAtual() == null) {
      await escolherEspaco(undefined, { progresso: [40, 95] })
    }
  } else {
    // A app já abre com a fotografia guardada; a resposta chega depois.
    void pedidoConta.then((ok) => nuxtApp.runWithContext(() => depoisDaConta(ok)))
  }

  /** Aplica a resposta do servidor sobre a conta, recebida depois de a app abrir. */
  async function depoisDaConta(ok: boolean) {
    const rota = (nuxtApp.$router as import('vue-router').Router).currentRoute.value
    if (!ok || !conta.value) {
      if (rota.path !== '/entrar') await navigateTo('/entrar')
      return
    }
    if (conta.value.utilizador.passwordTemporaria && rota.path !== '/conta') {
      await navigateTo('/conta')
      return
    }
    // O espaço aberto deixou de estar disponível (ex.: saiu da partilha).
    if (!conta.value.espacos.some((e) => e.id === obterEspacoAtual())) await escolherEspaco()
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
