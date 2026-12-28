import { ref } from 'vue'
import { modoToque, prepararModoSom } from './microfone'

/**
 * Toque das chamadas: o som está guardado no próprio código (as notas em `NOTAS`,
 * convertidas num WAV em memória), sem depender da internet. Uma página web não tem
 * acesso ao toque do telemóvel.
 *
 * Toca num `<audio>`, que o telemóvel trata como música. O browser só o deixa tocar
 * depois de autorizado **durante** um gesto da pessoa: por isso há um só elemento,
 * preparado no primeiro gesto com um som vazio (`prepararToque`) e reutilizado depois.
 */
type Tipo = 'a-receber' | 'a-ligar'
/** Cada nota: frequência (Hz), início e duração (s). O som repete-se a cada `ciclo`. */
type Som = { ciclo: number; volume: number; notas: [number, number, number][] }

const AMOSTRAS = 22_050
const REPETIR_MS = 2000
const NOTAS: Record<Tipo | 'vazio', Som> = {
  'a-receber': { ciclo: 2, volume: 0.9, notas: [784, 988, 784, 988].map((hz, i) => [hz, i * 0.22, 0.2]) },
  'a-ligar': { ciclo: 4, volume: 0.3, notas: [[425, 0, 1]] },
  vazio: { ciclo: 0.1, volume: 0, notas: [] },
}

/** WAV mono de 16 bits com as notas. */
export function criarWav({ ciclo, volume, notas }: Som): ArrayBuffer {
  const total = Math.round(ciclo * AMOSTRAS)
  const wav = new DataView(new ArrayBuffer(44 + total * 2))
  const texto = (onde: number, t: string) => [...t].forEach((c, i) => wav.setUint8(onde + i, c.charCodeAt(0)))
  texto(0, 'RIFF')
  wav.setUint32(4, 36 + total * 2, true)
  texto(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, AMOSTRAS, true)
  wav.setUint32(28, AMOSTRAS * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  texto(36, 'data')
  wav.setUint32(40, total * 2, true)
  for (const [hz, inicio, duracao] of notas) {
    const primeira = Math.round(inicio * AMOSTRAS)
    const n = Math.round(duracao * AMOSTRAS)
    for (let i = 0; i < n; i++) {
      const fase = (2 * Math.PI * hz * i) / AMOSTRAS
      // Os harmónicos ouvem-se melhor num altifalante pequeno; a entrada e a saída são suaves.
      const onda = (Math.sin(fase) + 0.35 * Math.sin(2 * fase) + 0.2 * Math.sin(3 * fase)) / 1.55
      const suave = Math.min(1, i / (0.02 * AMOSTRAS), (n - i) / (0.04 * AMOSTRAS))
      wav.setInt16(44 + (primeira + i) * 2, Math.round(onda * suave * volume * 32_767), true)
    }
  }
  return wav.buffer as ArrayBuffer
}

const enderecos: Partial<Record<keyof typeof NOTAS, string>> = {}
let som: HTMLAudioElement | null = null
let autorizado = false
let parar: (() => void) | null = null
let tentar: () => void = () => {}

/** Está a tocar mas o browser não deixa ouvir: um gesto em qualquer sítio resolve. */
export const toqueBloqueado = ref(false)

function por(qual: keyof typeof NOTAS): HTMLAudioElement {
  if (!som) {
    som = document.createElement('audio')
    som.setAttribute('playsinline', '')
    som.dataset.testid = 'chamada-toque'
    som.hidden = true
    document.body.append(som)
  }
  const endereco = (enderecos[qual] ??= URL.createObjectURL(new Blob([criarWav(NOTAS[qual])], { type: 'audio/wav' })))
  if (som.src !== endereco) som.src = endereco
  som.loop = qual !== 'vazio'
  return som
}

function autorizar(): void {
  if (parar) return tentar()
  if (autorizado) return
  // Não interrompe a música que a pessoa esteja a ouvir.
  prepararModoSom(true)
  por('vazio')
    .play()
    .then(() => (autorizado = true))
    .catch(() => {})
    .finally(() => {
      if (!parar) prepararModoSom(false)
    })
}

/** Autoriza o som nos gestos da pessoa (chamado uma vez, ao abrir a app). */
export function prepararToque(): void {
  for (const gesto of ['pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(gesto, autorizar, { capture: true, passive: true })
  }
}

/** `a-receber`: toque forte e vibração; `a-ligar`: o sinal que ouve quem liga. */
export function tocarToque(tipo: Tipo): void {
  pararToque()
  const receber = tipo === 'a-receber'
  if (receber) modoToque(true)
  const el = por(tipo)
  let ativo = true
  tentar = () => {
    if (!ativo || !el.paused) return
    el.play()
      .then(() => {
        autorizado = true
        if (ativo) toqueBloqueado.value = false
      })
      .catch((e: DOMException) => {
        // As outras falhas são interrupções: volta a tentar no ciclo seguinte.
        if (ativo && e?.name === 'NotAllowedError') toqueBloqueado.value = true
      })
  }
  // O sistema pode pausá-lo (ex.: um aviso de outra app): retoma-o.
  const ciclo = () => {
    if (receber) navigator.vibrate?.([400, 200, 400])
    tentar()
  }
  const relogio = setInterval(ciclo, REPETIR_MS)
  parar = () => {
    ativo = false
    clearInterval(relogio)
    toqueBloqueado.value = false
    el.pause()
    el.currentTime = 0
    if (receber) {
      navigator.vibrate?.(0)
      modoToque(false)
    }
  }
  ciclo()
}

export function pararToque(): void {
  parar?.()
  parar = null
}
