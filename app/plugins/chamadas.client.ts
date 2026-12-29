/** Mantém aberto, com sessão, o canal por onde chegam as chamadas de voz. */
const VERIFICAR_MS = 10_000

export default defineNuxtPlugin(() => {
  if (!podeLigar()) return
  prepararToque()
  const { conta } = useConta()
  const ativa = computed(() => (conta.value?.utilizador.passwordTemporaria ? null : (conta.value?.utilizador.id ?? null)))

  // Depois de um erro HTTP (ex.: servidor a reiniciar) o browser não volta a tentar sozinho.
  const garantir = () => {
    if (ativa.value && navigator.onLine) abrirCanalChamadas()
  }
  watch(
    ativa,
    (id, antes) => {
      if (antes) fecharCanalChamadas()
      if (id) garantir()
    },
    { immediate: true },
  )
  setInterval(garantir, VERIFICAR_MS)
  window.addEventListener('online', garantir)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && garantir())
  window.addEventListener('pagehide', desligarAoSair)

  // App Android: ecrã da chamada com o telemóvel bloqueado e microfone em segundo plano.
  const ponte = nativo()
  if (!ponte) return
  const { chamada, desligar } = useChamada()
  watch(() => chamada.value.fase, (fase) => ponte.faseChamada(fase))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && retomarChamadas())
  aoEventoNativo((e) => e.tipo === 'desligar' && void desligar())
})
