/**
 * Gravação de voz com o microfone (`MediaRecorder`). `iniciar` tem de vir de um toque:
 * o browser pergunta à pessoa se autoriza o microfone.
 */
import { MAX_DURACAO_AUDIO_MS } from '~/utils/mensagens'

/** Do mais para o menos compatível: o MP4/AAC toca em todos, incluindo iPhones antigos. */
const FORMATOS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']

export type Gravacao = { som: Blob; duracaoMs: number }

export const podeGravar = (): boolean =>
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export function useGravador() {
  /** `gravada`: chegou ao limite de tempo (ou o envio falhou) e espera por enviar/apagar. */
  const estado = ref<'parado' | 'a-pedir' | 'a-gravar' | 'gravada'>('parado')
  const duracaoMs = ref(0)
  let gravador: MediaRecorder | null = null
  let microfone: MediaStream | null = null
  let partes: Blob[] = []
  let inicio = 0
  let relogio: ReturnType<typeof setInterval> | undefined
  let parada: Promise<void> = Promise.resolve()
  /** Muda ao cancelar, para ignorar uma autorização que chegue depois. */
  let vez = 0

  function largarMicrofone() {
    clearInterval(relogio)
    microfone?.getTracks().forEach((f) => f.stop())
    microfone = null
  }

  async function iniciar(): Promise<void> {
    if (estado.value !== 'parado') return
    const esta = ++vez
    estado.value = 'a-pedir'
    let som: MediaStream
    try {
      som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      if (esta === vez) estado.value = 'parado'
      const nome = (e as DOMException)?.name
      const mensagem =
        nome === 'NotAllowedError' ? 'Autoriza o microfone no browser para gravar.' : 'Não foi possível usar o microfone.'
      throw new Error(mensagem, { cause: e })
    }
    if (esta !== vez) {
      som.getTracks().forEach((f) => f.stop())
      return
    }
    microfone = som
    partes = []
    try {
      const mimeType = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f))
      const novo = new MediaRecorder(som, { mimeType, audioBitsPerSecond: 32_000 })
      gravador = novo
      novo.ondataavailable = (e) => {
        if (esta === vez && e.data.size) partes.push(e.data)
      }
      // Também para sozinho se o microfone for tirado (ex.: entrou uma chamada).
      parada = new Promise((resolver) => {
        novo.onstop = () => {
          if (esta === vez) {
            duracaoMs.value = Math.min(performance.now() - inicio, MAX_DURACAO_AUDIO_MS)
            estado.value = 'gravada'
            largarMicrofone()
          }
          resolver()
        }
      })
      novo.start()
    } catch (e) {
      largarMicrofone()
      estado.value = 'parado'
      throw new Error('Não foi possível usar o microfone.', { cause: e })
    }
    inicio = performance.now()
    duracaoMs.value = 0
    estado.value = 'a-gravar'
    relogio = setInterval(() => {
      duracaoMs.value = Math.min(performance.now() - inicio, MAX_DURACAO_AUDIO_MS)
      if (duracaoMs.value >= MAX_DURACAO_AUDIO_MS) void parar()
    }, 200)
  }

  /** Para e devolve o que foi gravado (`null` se não houver nada). */
  async function parar(): Promise<Gravacao | null> {
    if (gravador?.state === 'recording') gravador.stop()
    await parada
    if (estado.value !== 'gravada' || !partes.length) return null
    return { som: new Blob(partes, { type: partes[0]!.type }), duracaoMs: Math.round(duracaoMs.value) }
  }

  function cancelar() {
    vez++
    if (gravador?.state === 'recording') gravador.stop()
    gravador = null
    partes = []
    largarMicrofone()
    estado.value = 'parado'
    duracaoMs.value = 0
  }

  onBeforeUnmount(cancelar)
  return { estado, duracaoMs, iniciar, parar, cancelar }
}
