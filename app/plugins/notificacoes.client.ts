/**
 * Notificações push: confirma a subscrição deste dispositivo quando há sessão (também
 * depois de entrar ou mudar de língua) e abre a conversa ao tocar num aviso.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const { verificar } = useNotificacoes()
  const { conta } = useConta()
  const { lingua } = useI18n()

  watch(
    [() => conta.value?.utilizador.id, () => !!conta.value?.utilizador.passwordTemporaria, lingua],
    ([id, temporaria]) => {
      if (id && !temporaria) void verificar()
    },
    { immediate: true },
  )

  aoEventoNativo((e) => {
    if (e.tipo !== 'abrir' || !e.caminho.startsWith('/mensagens')) return
    void nuxtApp.runWithContext(() => navigateTo(e.caminho))
    retomarChamadas()
  })

  // O service worker (`public/push-sw.js`) pede para abrir a página do aviso.
  navigator.serviceWorker?.addEventListener('message', (e) => {
    const { tipo, caminho } = (e.data ?? {}) as { tipo?: string; caminho?: string }
    if (tipo !== 'pm-abrir' || !caminho?.startsWith('/mensagens')) return
    void nuxtApp.runWithContext(() => navigateTo(caminho))
    void atenderSePedido()
  })
})
