import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** `AudioContext` como o do iPhone: só arranca com um gesto; depois disso, sempre. */
let gesto = false
let notas = 0
let criados = 0
class ContextoFalso extends EventTarget {
  state = 'suspended'
  currentTime = 0
  destination = {}
  livre = false
  pedidos: (() => void)[] = []
  constructor() {
    super()
    criados++
  }
  resume() {
    if (gesto) this.livre = true
    return new Promise<void>((ok) => {
      this.pedidos.push(ok)
      if (this.livre) void Promise.resolve().then(() => this.mudar('running'))
    })
  }
  suspend() {
    return Promise.resolve().then(() => this.mudar('suspended'))
  }
  mudar(estado: string) {
    if (this.state === estado) return
    this.state = estado
    if (estado === 'running') this.pedidos.splice(0).forEach((ok) => ok())
    this.dispatchEvent(new Event('statechange'))
  }
  no() {
    const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} }
    return { gain: param, frequency: param, connect: (d: unknown) => d, disconnect() {}, start: () => notas++, stop() {} }
  }
  createGain = () => this.no()
  createOscillator = () => this.no()
}

const janela = new EventTarget()
const documento = Object.assign(new EventTarget(), { visibilityState: 'visible' })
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
    vi.stubGlobal('AudioContext', ContextoFalso)
    vi.stubGlobal('window', janela)
    vi.resetModules()
    gesto = false
    notas = criados = 0
    toque = await import('../../app/utils/toque')
    // Depois do import: o Vue também lê o `document` ao carregar.
    vi.stubGlobal('document', documento)
    toque.prepararToque()
  })
  afterEach(() => {
    toque.pararToque()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('depois de um gesto na app, toca logo que a chamada chega e repete', async () => {
    await tocarNoEcra()
    expect(notas).toBe(0)
    toque.tocarToque('a-receber')
    await vi.advanceTimersByTimeAsync(50)
    expect(notas).toBe(4)
    await vi.advanceTimersByTimeAsync(2000)
    expect(notas).toBe(8)
    expect(toque.toqueBloqueado.value).toBe(false)
    toque.pararToque()
    await vi.advanceTimersByTimeAsync(5000)
    expect(notas).toBe(8)
    // A chamada seguinte também toca, com o mesmo som já autorizado.
    toque.tocarToque('a-ligar')
    await vi.advanceTimersByTimeAsync(50)
    expect(notas).toBe(9)
    expect(criados).toBe(1)
  })

  it('sem gesto fica bloqueado e avisa; um toque no ecrã liga o som uma só vez', async () => {
    toque.tocarToque('a-receber')
    await vi.advanceTimersByTimeAsync(4500)
    expect(notas).toBe(0)
    expect(toque.toqueBloqueado.value).toBe(true)
    await tocarNoEcra()
    expect(notas).toBe(4)
    expect(toque.toqueBloqueado.value).toBe(false)
  })

  it('no iPhone toca em silêncio, sem tirar o som ao microfone aberto', async () => {
    const audioSession = { type: 'auto' }
    const faixa = { stop: vi.fn() }
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [faixa] }))
    vi.stubGlobal('navigator', { audioSession, mediaDevices: { getUserMedia } })
    const microfone = await import('../../app/utils/microfone')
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
