/**
 * Instalação do PWA (botão "Instalar a app" no browser).
 *
 * O `beforeinstallprompt` só dispara em browsers que suportam instalação
 * (Chrome/Edge/Android). No Safari/iOS não dispara (a app é adicionada
 * manualmente via "Adicionar ao ecrã principal"), pelo que nesses mostramos uma
 * instrução em vez do botão.
 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function useInstalarPwa() {
  const instalavel = ref(false)
  const instalada = ref(false)
  const ehIos = ref(false)
  let promptEvento: BeforeInstallPromptEvent | null = null

  if (import.meta.client) {
    // Safari no iOS (não Chrome/Firefox/Edge iOS) não suporta `beforeinstallprompt`.
    const ua = navigator.userAgent
    ehIos.value = /iPad|iPhone|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)

    function atualizarInstalada() {
      instalada.value =
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true
    }
    atualizarInstalada()

    window.addEventListener('beforeinstallprompt', (evento) => {
      evento.preventDefault()
      promptEvento = evento as BeforeInstallPromptEvent
      instalavel.value = true
    })

    window.addEventListener('appinstalled', () => {
      instalavel.value = false
      instalada.value = true
    })
  }

  async function instalar() {
    if (!promptEvento) return
    promptEvento.prompt()
    const escolha = await promptEvento.userChoice
    if (escolha?.outcome === 'accepted') {
      instalavel.value = false
      instalada.value = true
    }
    promptEvento = null
  }

  /** Mostra o botão de instalação (browser suportado + não instalado). */
  const visivel = computed(() => instalavel.value && !instalada.value)

  /** Mostra a instrução manual no iOS/Safari (não instalado). */
  const mostrarInstrucaoIos = computed(() => ehIos.value && !instalada.value)

  return { visivel, mostrarInstrucaoIos, instalar }
}
