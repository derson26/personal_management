import { estaDesbloqueada, bloquearAgora } from '~/utils/desbloqueio'

/**
 * Bloqueia a app automaticamente após um período de inatividade (sem cliques,
 * teclas ou toques). Só atua quando a app está desbloqueada (tem PIN definido).
 */
export default defineNuxtPlugin(() => {
  const TEMPO_INATIVIDADE_MS = 5 * 60 * 1000 // 5 minutos

  let temporizador: ReturnType<typeof setTimeout> | null = null

  async function bloquearPorInatividade() {
    if (!estaDesbloqueada()) return
    await bloquearAgora()
    await navigateTo('/entrar')
  }

  function reiniciar() {
    if (temporizador) clearTimeout(temporizador)
    temporizador = setTimeout(bloquearPorInatividade, TEMPO_INATIVIDADE_MS)
  }

  const eventos = ['click', 'keydown', 'touchstart', 'scroll']
  for (const evento of eventos) {
    window.addEventListener(evento, reiniciar, { passive: true })
  }
  reiniciar()
})
