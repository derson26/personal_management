/**
 * Toque das chamadas, feito no próprio browser (sem ficheiro de som). O browser só
 * deixa tocar depois de a pessoa ter tocado na página; senão fica só a vibração.
 */
let parar: (() => void) | null = null

/** `a-receber`: toque forte e vibração; `a-ligar`: o sinal que ouve quem liga. */
export function tocarToque(tipo: 'a-receber' | 'a-ligar'): void {
  pararToque()
  const receber = tipo === 'a-receber'
  let contexto: AudioContext | null = null
  try {
    contexto = new AudioContext()
  } catch {
    // sem som neste browser
  }
  const nota = (hz: number, inicio: number, duracao: number) => {
    const som = contexto!.createOscillator()
    const volume = contexto!.createGain()
    const t = contexto!.currentTime + inicio
    som.frequency.value = hz
    volume.gain.setValueAtTime(0, t)
    volume.gain.linearRampToValueAtTime(receber ? 0.25 : 0.06, t + 0.03)
    volume.gain.setValueAtTime(receber ? 0.25 : 0.06, t + duracao - 0.05)
    volume.gain.linearRampToValueAtTime(0, t + duracao)
    som.connect(volume).connect(contexto!.destination)
    som.start(t)
    som.stop(t + duracao)
  }
  const ciclo = () => {
    if (receber) navigator.vibrate?.([400, 200, 400])
    if (contexto?.state !== 'running') return void contexto?.resume().catch(() => {})
    if (receber) [784, 988, 784, 988].forEach((hz, i) => nota(hz, i * 0.22, 0.2))
    else nota(425, 0, 1)
  }
  ciclo()
  const relogio = setInterval(ciclo, receber ? 2000 : 4000)
  parar = () => {
    clearInterval(relogio)
    if (receber) navigator.vibrate?.(0)
    void contexto?.close().catch(() => {})
  }
}

export function pararToque(): void {
  parar?.()
  parar = null
}
