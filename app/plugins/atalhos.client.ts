import { bloquearApp } from '~/utils/desbloqueio'

/**
 * Atalhos de teclado globais.
 * - Cmd+L (macOS) / Ctrl+L (Windows/Linux): bloqueia a app (pede o PIN).
 */
export default defineNuxtPlugin(() => {
  function aoTeclar(evento: KeyboardEvent) {
    const modificador = evento.metaKey || evento.ctrlKey
    if (modificador && evento.key.toLowerCase() === 'l') {
      evento.preventDefault()
      bloquearApp()
    }
  }

  window.addEventListener('keydown', aoTeclar)
})
