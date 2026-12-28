import { ref } from 'vue'

/**
 * Voz da outra pessoa numa chamada. O telemóvel só deixa tocar um elemento de som
 * autorizado **durante** um toque da pessoa, e a voz só chega segundos depois: por isso
 * há um só `<audio>`, na página, preparado ao carregar em Ligar/Atender
 * (`prepararAltifalante`) e reutilizado em todas as chamadas.
 */
const GESTOS = ['pointerup', 'touchend', 'click', 'keydown']
const REPETIR_MS = 500

let som: HTMLAudioElement | null = null
let ativo = false
let relogio: ReturnType<typeof setTimeout> | undefined

/** A voz chegou mas o browser não a deixa ouvir: um toque em qualquer sítio resolve. */
export const vozBloqueada = ref(false)

function obter(): HTMLAudioElement {
  if (som) return som
  som = document.createElement('audio')
  som.setAttribute('playsinline', '')
  som.dataset.testid = 'chamada-som'
  som.hidden = true
  // O sistema pode pausá-la (ex.: uma chamada normal ou outra app a tocar): retoma-a.
  som.addEventListener('pause', () => {
    clearTimeout(relogio)
    if (ativo) relogio = setTimeout(retomar, REPETIR_MS)
  })
  document.body.append(som)
  return som
}

function tocar(): void {
  obter()
    .play()
    .then(() => (vozBloqueada.value = false))
    .catch((e: DOMException) => {
      // As outras falhas são interrupções (ex.: mudou o som): não precisam da pessoa.
      if (ativo && e?.name === 'NotAllowedError') vozBloqueada.value = true
    })
}

function retomar(): void {
  if (ativo && som?.paused) tocar()
}

/** Chamar logo no toque em Ligar/Atender, antes de qualquer `await`. */
export function prepararAltifalante(): void {
  obter().play().catch(() => {})
}

export function ligarAltifalante(voz: MediaStream): void {
  const el = obter()
  if (!ativo) {
    ativo = true
    for (const g of GESTOS) window.addEventListener(g, retomar, { capture: true, passive: true })
    document.addEventListener('visibilitychange', retomar)
  }
  if (el.srcObject !== voz) el.srcObject = voz
  tocar()
}

export function pararAltifalante(): void {
  ativo = false
  clearTimeout(relogio)
  vozBloqueada.value = false
  for (const g of GESTOS) window.removeEventListener(g, retomar, { capture: true })
  document.removeEventListener('visibilitychange', retomar)
  if (!som) return
  som.pause()
  som.srcObject = null
}
