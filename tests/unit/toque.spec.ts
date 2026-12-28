import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** `<audio>` como o do telemóvel: só toca depois de autorizado durante um gesto. */
let gesto = false
let criados: AudioFalso[] = []
class AudioFalso {
  dataset: Record<string, string> = {}
  hidden = false
  loop = false
  paused = true
  currentTime = 0
  src = ''
  livre = false
  constructor() {
    criados.push(this)
  }
  setAttribute() {}
  play() {
    if (gesto) this.livre = true
    if (!this.livre) return Promise.reject(new DOMException('x', 'NotAllowedError'))
    this.paused = false
    // O som vazio acaba logo; o toque repete-se.
    if (!this.loop) setTimeout(() => (this.paused ||= !this.loop), 100)
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
}

const janela = new EventTarget()
const documento = { createElement: () => new AudioFalso(), body: { append() {} } }
const tocarNoEcra = async () => {
  gesto = true
  janela.dispatchEvent(new Event('click'))
  gesto = false
  await vi.advanceTimersByTimeAsync(0)
}

describe('toque das chamadas', () => {
  let toque: typeof import('../../app/utils/toque')
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', janela)
    vi.resetModules()
    gesto = false
    criados = []
    let n = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`)
    toque = await import('../../app/utils/toque')
    // Depois do import: o Vue também lê o `document` ao carregar.
    vi.stubGlobal('document', documento)
    toque.prepararToque()
  })
  afterEach(() => {
    toque.pararToque()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('depois de um gesto na app, toca logo que a chamada chega, com um só elemento de som', async () => {
    await tocarNoEcra()
    await vi.advanceTimersByTimeAsync(200)
    const [som] = criados
    expect(som!.paused).toBe(true)
    toque.tocarToque('a-receber')
    await vi.advanceTimersByTimeAsync(0)
    expect(som).toMatchObject({ paused: false, loop: true })
    expect(toque.toqueBloqueado.value).toBe(false)
    // O sistema pausou-o (ex.: um aviso de outra app): volta a tocar.
    som!.pause()
    await vi.advanceTimersByTimeAsync(2000)
    expect(som!.paused).toBe(false)
    const deReceber = som!.src
    toque.pararToque()
    await vi.advanceTimersByTimeAsync(5000)
    expect(som!.paused).toBe(true)
    toque.tocarToque('a-ligar')
    expect(som!.paused).toBe(false)
    expect(som!.src).not.toBe(deReceber)
    expect(criados).toHaveLength(1)
  })

  it('sem gesto fica bloqueado e avisa; um toque no ecrã liga o som', async () => {
    toque.tocarToque('a-receber')
    await vi.advanceTimersByTimeAsync(4500)
    expect(criados[0]!.paused).toBe(true)
    expect(toque.toqueBloqueado.value).toBe(true)
    await tocarNoEcra()
    expect(criados[0]!.paused).toBe(false)
    expect(toque.toqueBloqueado.value).toBe(false)
  })

  it('o som guardado no código é um WAV válido, audível e sem distorção', () => {
    const wav = new DataView(toque.criarWav({ ciclo: 1, volume: 0.9, notas: [[784, 0, 0.5]] }))
    const texto = (de: number) => String.fromCharCode(...new Uint8Array(wav.buffer, de, 4))
    expect([texto(0), texto(8), texto(36)]).toEqual(['RIFF', 'WAVE', 'data'])
    expect(wav.byteLength).toBe(44 + 22_050 * 2)
    expect(wav.getUint32(40, true)).toBe(22_050 * 2)
    const amostras = [...new Int16Array(wav.buffer, 44)].map(Math.abs)
    const maximo = Math.max(...amostras.slice(0, 11_025))
    expect(maximo).toBeGreaterThan(15_000)
    expect(maximo).toBeLessThan(32_767)
    expect(Math.max(...amostras.slice(11_025))).toBe(0)
  })

  it('no iPhone toca em silêncio, sem tirar o som ao microfone aberto', async () => {
    const audioSession = { type: 'auto' }
    const faixa = { stop: vi.fn() }
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [faixa] }))
    vi.stubGlobal('navigator', { audioSession, mediaDevices: { getUserMedia } })
    const microfone = await import('../../app/utils/microfone')
    // Autorizar o som não interrompe a música de outra app.
    janela.dispatchEvent(new Event('click'))
    expect(audioSession.type).toBe('ambient')
    await vi.advanceTimersByTimeAsync(0)
    expect(audioSession.type).toBe('auto')
    toque.tocarToque('a-receber')
    expect(audioSession.type).toBe('playback')
    toque.pararToque()
    expect(audioSession.type).toBe('auto')

    const som = await microfone.pedirMicrofone()
    expect(audioSession.type).toBe('play-and-record')
    toque.tocarToque('a-receber')
    toque.pararToque()
    expect(audioSession.type).toBe('play-and-record')
    microfone.largarMicrofone(som)
    expect(audioSession.type).toBe('auto')

    getUserMedia.mockRejectedValueOnce(new Error('sem microfone'))
    await expect(microfone.pedirMicrofone()).rejects.toThrow()
    expect(audioSession.type).toBe('auto')
  })
})
