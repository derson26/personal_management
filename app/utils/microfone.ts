/**
 * Microfone e modo de som do dispositivo.
 *
 * No iPhone (`navigator.audioSession`, Safari 16.4+), o som feito pela página fica mudo
 * com o interruptor lateral em silêncio e, com o microfone aberto, só se ouve no modo
 * `play-and-record`. Nos outros browsers não existe e nada disto se aplica.
 */
type ModoSom = 'auto' | 'ambient' | 'playback' | 'play-and-record'

const abertos = new Set<MediaStream>()
let aPedir = 0

function modoSom(modo: ModoSom): void {
  const sessao = (navigator as { audioSession?: { type: string } }).audioSession
  if (!sessao || sessao.type === modo) return
  try {
    sessao.type = modo
  } catch {
    // modo não suportado: fica o do browser
  }
}

const emUso = () => aPedir > 0 || abertos.size > 0

/** O toque ouve-se mesmo em silêncio. Com o microfone aberto não muda (deixava de captar). */
export function modoToque(ligado: boolean): void {
  if (!emUso()) modoSom(ligado ? 'playback' : 'auto')
}

/** Som vazio que autoriza o toque: não interrompe a música de outra app. */
export function prepararModoSom(ligado: boolean): void {
  if (!emUso()) modoSom(ligado ? 'ambient' : 'auto')
}

/** Pede o microfone (tem de vir de um toque: o browser pergunta à pessoa se autoriza). */
export async function pedirMicrofone(): Promise<MediaStream> {
  aPedir++
  modoSom('play-and-record')
  try {
    const som = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    abertos.add(som)
    return som
  } catch (e) {
    const recusado = (e as DOMException)?.name === 'NotAllowedError'
    throw new Error(recusado ? 'Autoriza o microfone no browser para falar.' : 'Não foi possível usar o microfone.', { cause: e })
  } finally {
    aPedir--
    if (!emUso()) modoSom('auto')
  }
}

export function largarMicrofone(som: MediaStream | null): void {
  if (!som) return
  som.getTracks().forEach((f) => f.stop())
  if (abertos.delete(som) && !emUso()) modoSom('auto')
}
