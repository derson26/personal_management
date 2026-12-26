/**
 * N.º de mensagens por ler, partilhado pela barra superior, o menu e a página das
 * mensagens. O `NavApp` (sempre montado com sessão) verifica-o de tempos a tempos,
 * só com internet e com a app à vista.
 */
const INTERVALO_MS = 15_000

export function useNaoLidas() {
  const naoLidas = useState<number>('pm.mensagens.por-ler', () => 0)
  const { conta } = useConta()

  async function atualizarNaoLidas(): Promise<void> {
    const utilizador = conta.value?.utilizador
    if (!utilizador || utilizador.passwordTemporaria) {
      naoLidas.value = 0
      return
    }
    if (!navigator.onLine || document.visibilityState !== 'visible') return
    try {
      const { n } = await $fetch<{ n: number }>('/api/mensagens/nao-lidas')
      // A conta pode ter mudado enquanto o pedido corria.
      if (conta.value?.utilizador.id === utilizador.id) naoLidas.value = n
    } catch {
      // sem rede ou sessão expirada: tenta no próximo ciclo
    }
  }

  return { naoLidas, atualizarNaoLidas }
}

/** Mantém o n.º atualizado enquanto o componente estiver montado. */
export function useMensagensPorLer() {
  const { naoLidas, atualizarNaoLidas } = useNaoLidas()
  const { conta } = useConta()
  let temporizador: ReturnType<typeof setInterval> | undefined

  watch(() => conta.value?.utilizador.id, () => void atualizarNaoLidas())
  onMounted(() => {
    void atualizarNaoLidas()
    temporizador = setInterval(atualizarNaoLidas, INTERVALO_MS)
    document.addEventListener('visibilitychange', atualizarNaoLidas)
  })
  onUnmounted(() => {
    clearInterval(temporizador)
    document.removeEventListener('visibilitychange', atualizarNaoLidas)
  })
  return { naoLidas }
}
