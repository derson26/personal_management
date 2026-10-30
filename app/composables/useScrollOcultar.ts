import { ref } from 'vue'

/**
 * Estado partilhado do efeito parallax do topo: o cabeçalho (NavApp) e o submenu
 * "Ver / Inserir" (SubNav) escondem-se ao rolar para baixo e reaparecem ao rolar
 * para cima — assim a secção não fica escondida quando o utilizador volta a subir.
 */
const oculto = ref(false)
let ultimaPosicao = 0
let registado = false

function aoRolar() {
  const atual = window.scrollY
  const delta = atual - ultimaPosicao

  if (delta > 6) oculto.value = true
  else if (delta < -6) oculto.value = false

  // Junto ao topo mantém sempre visível.
  if (atual < 90) oculto.value = false

  ultimaPosicao = atual
}

/** Mostra de novo (usado ao navegar entre páginas/abas). */
function repor() {
  oculto.value = false
  if (typeof window !== 'undefined') ultimaPosicao = window.scrollY
}

/** Regista (uma única vez) o listener de scroll e devolve o estado partilhado. */
export function useScrollOcultar() {
  if (!registado && typeof window !== 'undefined') {
    registado = true
    window.addEventListener('scroll', aoRolar, { passive: true })
    aoRolar()
  }
  return { oculto, repor }
}
