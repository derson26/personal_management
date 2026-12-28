import { ref } from 'vue'
import { modoToque } from './microfone'

/**
 * Toque das chamadas, feito no próprio browser (sem ficheiro de som; uma página web não
 * tem acesso ao toque do telemóvel). O browser só deixa tocar depois de um gesto da
 * pessoa e, no iPhone, só o som autorizado **durante** esse gesto: por isso há um só
 * `AudioContext`, preparado no primeiro gesto (`prepararToque`) e reutilizado depois.
 */
type Tipo = 'a-receber' | 'a-ligar'

let contexto: AudioContext | null = null
let autorizado = false
let parar: (() => void) | null = null

/** Está a tocar mas o browser não deixa ouvir: um gesto em qualquer sítio resolve. */
export const toqueBloqueado = ref(false)

function obterContexto(): AudioContext | null {
  try {
    contexto ??= new AudioContext()
  } catch {
    // sem som neste browser
  }
  return contexto
}

function autorizar(): void {
  // Já autorizado e nada a tocar: não acorda o som a cada gesto.
  if (autorizado && !parar) return
  const c = obterContexto()
  if (!c || c.state === 'running') return
  c.resume()
    .then(() => {
      autorizado = true
      // Fica pronto, mas parado, para não gastar bateria.
      if (!parar) return c.suspend()
    })
    .catch(() => {})
}

/** Autoriza o som nos gestos da pessoa (chamado uma vez, ao abrir a app). */
export function prepararToque(): void {
  for (const gesto of ['pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(gesto, autorizar, { capture: true, passive: true })
  }
  // Ao sair da app o iPhone interrompe o som: volta a autorizá-lo no gesto seguinte.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') autorizado = false
  })
}

/** `a-receber`: toque forte e vibração; `a-ligar`: o sinal que ouve quem liga. */
export function tocarToque(tipo: Tipo): void {
  pararToque()
  const receber = tipo === 'a-receber'
  const intervalo = receber ? 2000 : 4000
  if (receber) modoToque(true)
  const c = obterContexto()
  const saida = c?.createGain()
  if (c && saida) {
    saida.gain.value = receber ? 0.5 : 0.2
    saida.connect(c.destination)
  }
  const nota = (hz: number, inicio: number, duracao: number) => {
    const som = c!.createOscillator()
    const volume = c!.createGain()
    const t = c!.currentTime + inicio
    som.frequency.value = hz
    volume.gain.setValueAtTime(0, t)
    volume.gain.linearRampToValueAtTime(1, t + 0.03)
    volume.gain.setValueAtTime(1, t + duracao - 0.05)
    volume.gain.linearRampToValueAtTime(0, t + duracao)
    som.connect(volume).connect(saida!)
    som.start(t)
    som.stop(t + duracao)
  }
  let ultimo = -Infinity
  const soar = () => {
    if (c?.state !== 'running') return void c?.resume().catch(() => {})
    toqueBloqueado.value = false
    // O som pode ter começado entre dois ciclos: não sobrepõe dois toques.
    if (Date.now() - ultimo < intervalo - 300) return
    ultimo = Date.now()
    if (receber) [784, 988, 784, 988].forEach((hz, i) => nota(hz, i * 0.22, 0.2))
    else nota(425, 0, 1)
  }
  const ciclo = () => {
    if (receber) navigator.vibrate?.([400, 200, 400])
    soar()
  }
  // O som começa um instante depois de pedido (ou só no próximo gesto): toca logo que possa.
  c?.addEventListener('statechange', soar)
  const relogio = setInterval(ciclo, intervalo)
  const aviso = setTimeout(() => (toqueBloqueado.value = !!c && c.state !== 'running'), 700)
  parar = () => {
    clearInterval(relogio)
    clearTimeout(aviso)
    toqueBloqueado.value = false
    c?.removeEventListener('statechange', soar)
    saida?.disconnect()
    if (receber) {
      navigator.vibrate?.(0)
      modoToque(false)
    }
    void c?.suspend().catch(() => {})
  }
  ciclo()
}

export function pararToque(): void {
  parar?.()
  parar = null
}
