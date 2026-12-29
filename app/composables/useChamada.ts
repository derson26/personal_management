/**
 * Chamada de voz deste dispositivo (uma de cada vez). O som vai direto entre os dois
 * browsers (WebRTC); o servidor (`server/lib/chamadas.ts`) só avisa e passa os sinais.
 *
 * Quem liga faz sempre a oferta (também a de religar quando a rede muda), por isso
 * nunca há duas ofertas cruzadas. O canal de eventos é aberto por `chamadas.client.ts`.
 */
import type { EventoChamada, MotivoFim } from '../../server/lib/chamadas'
import type { ContactoMensagens } from '~/utils/mensagens'

type Sinal =
  | { oferta: RTCSessionDescriptionInit; n: number }
  | { resposta: RTCSessionDescriptionInit; n: number }
  | { caminho: RTCIceCandidateInit }

export type FaseChamada =
  | 'livre'
  /** A ligar: à espera que a outra pessoa atenda. */
  | 'a-ligar'
  /** Estão a ligar-me. */
  | 'a-receber'
  /** Atendida, a estabelecer o som (ou a religar). */
  | 'a-estabelecer'
  | 'em-curso'
  /** Mostra uns segundos porque acabou. */
  | 'terminada'

export type FimChamada = MotivoFim | 'sem-ligacao' | 'caiu'
type EstadoChamada = {
  fase: FaseChamada
  id: string | null
  contacto: Pick<ContactoMensagens, 'id' | 'nome' | 'admin'> | null
  /** A ligar: já há um dispositivo da outra pessoa a tocar. */
  toca: boolean
  mudo: boolean
  /** Momento em que o som começou (ms). */
  inicio: number | null
  fim: FimChamada | null
  erro: string
}

const LIVRE: EstadoChamada = { fase: 'livre', id: null, contacto: null, toca: false, mudo: false, inicio: null, fim: null, erro: '' }
/** Tempo sem som até desistir (rede perdida ou dispositivos que não se encontram). */
const DESISTIR_MS = 30_000
const RELIGAR_MS = 6000
const MOSTRAR_FIM_MS = 4000

/** Um por separador/app aberta: identifica este cliente no servidor. */
const cliente = globalThis.crypto?.randomUUID?.() ?? `cliente-${Date.now()}-${Math.random().toString(36).slice(2)}`

const chamada = ref<EstadoChamada>({ ...LIVRE })
let canal: EventSource | null = null
let ligacao: RTCPeerConnection | null = null
/** Canal direto entre os dois, só para dizer que um desligou (mesmo com o servidor em baixo). */
let canalFim: RTCDataChannel | null = null
let microfone: MediaStream | null = null
let ecraLigado: { release: () => Promise<void> } | null = null
let souQuemLiga = false
let nOferta = 0
/** Muda em cada chamada: o que ficou a meio na anterior é ignorado. */
let vez = 0
let fila: Promise<unknown> = Promise.resolve()
let prontaParaSinais: () => void = () => {}
let pronta: Promise<void> = Promise.resolve()
let relogioDesistir: ReturnType<typeof setTimeout> | undefined
let relogioReligar: ReturnType<typeof setInterval> | undefined
let relogioFim: ReturnType<typeof setTimeout> | undefined

export const podeLigar = (): boolean =>
  typeof RTCPeerConnection !== 'undefined' && typeof EventSource !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

const pedir = <T>(caminho: string, corpo: object = {}) =>
  $fetch<T>(`/api/chamadas${caminho}`, { method: 'POST', body: { cliente, ...corpo } })

let filaEnvio: Promise<unknown> = Promise.resolve()
/** Pela ordem certa: um caminho de rede não pode chegar antes da oferta. */
function enviarSinal(dados: Sinal): void {
  const { id } = chamada.value
  filaEnvio = filaEnvio.then(() => pedir(`/${id}/sinal`, { dados })).catch(() => {})
}

/** Liberta tudo (microfone, ligação, toque) e mostra porque acabou, se houver motivo. */
function limpar(fim: FimChamada | null, erro = ''): void {
  vez++
  pararToque()
  clearTimeout(relogioDesistir)
  clearInterval(relogioReligar)
  clearTimeout(relogioFim)
  if (ligacao) {
    const pc = ligacao
    pc.onconnectionstatechange = null
    pc.ontrack = null
    if (canalFim?.readyState === 'open') {
      canalFim.onmessage = null
      canalFim.send('fim')
      // Fechar já perdia o aviso; o microfone é largado a seguir, por isso não passa som.
      setTimeout(() => pc.close(), 500)
    } else pc.close()
  }
  canalFim = null
  ligacao = null
  largarMicrofone(microfone)
  microfone = null
  pararAltifalante()
  void ecraLigado?.release().catch(() => {})
  ecraLigado = null
  prontaParaSinais()
  const { contacto, inicio } = chamada.value
  if (contacto) void fecharAvisos(contacto.id, 'chamada')
  if (!fim && !erro) {
    chamada.value = { ...LIVRE }
    return
  }
  chamada.value = { ...LIVRE, fase: 'terminada', contacto, inicio, fim, erro }
  relogioFim = setTimeout(() => (chamada.value = { ...LIVRE }), erro ? MOSTRAR_FIM_MS * 2 : MOSTRAR_FIM_MS)
}

function comecar(fase: 'a-ligar' | 'a-receber', contacto: EstadoChamada['contacto'], id: string | null): void {
  clearTimeout(relogioFim)
  vez++
  fila = Promise.resolve()
  filaEnvio = Promise.resolve()
  pronta = new Promise((resolver) => (prontaParaSinais = resolver))
  souQuemLiga = fase === 'a-ligar'
  nOferta = 0
  adiados = []
  chamada.value = { ...LIVRE, fase, contacto, id }
}

async function oferecer(): Promise<void> {
  const pc = ligacao
  if (!pc) return
  const n = ++nOferta
  await pc.setLocalDescription(await pc.createOffer({ iceRestart: n > 1 }))
  if (pc === ligacao && n === nOferta) enviarSinal({ oferta: pc.localDescription!.toJSON(), n })
}

/** À espera de som: quem liga vai insistindo; ao fim de 30 s os dois desistem. */
function esperarSom(): void {
  clearTimeout(relogioDesistir)
  clearInterval(relogioReligar)
  relogioDesistir = setTimeout(() => void desligar(chamada.value.inicio ? 'caiu' : 'sem-ligacao'), DESISTIR_MS)
  if (souQuemLiga) relogioReligar = setInterval(() => void oferecer().catch(() => {}), RELIGAR_MS)
}

function aoMudarLigacao(): void {
  const estado = ligacao?.connectionState
  if (estado === 'connected') {
    clearTimeout(relogioDesistir)
    clearInterval(relogioReligar)
    chamada.value = { ...chamada.value, fase: 'em-curso', inicio: chamada.value.inicio ?? Date.now() }
  } else if ((estado === 'disconnected' || estado === 'failed') && chamada.value.fase === 'em-curso') {
    chamada.value = { ...chamada.value, fase: 'a-estabelecer' }
    esperarSom()
  }
}

function criarLigacao(iceServers: RTCIceServer[], som: MediaStream): void {
  const pc = new RTCPeerConnection({ iceServers })
  ligacao = pc
  for (const faixa of som.getTracks()) pc.addTrack(faixa, som)
  pc.onicecandidate = (e) => {
    if (pc === ligacao && e.candidate) enviarSinal({ caminho: e.candidate.toJSON() })
  }
  pc.ontrack = (e) => ligarAltifalante(e.streams[0] ?? new MediaStream([e.track]))
  canalFim = pc.createDataChannel('fim', { negotiated: true, id: 0 })
  canalFim.onmessage = () => void desligar()
  pc.onconnectionstatechange = aoMudarLigacao
  chamada.value = { ...chamada.value, fase: 'a-estabelecer' }
  esperarSom()
  prontaParaSinais()
  void manterEcraLigado()
}

/** No telemóvel, o ecrã bloqueado pode cortar o som: mantém-no ligado durante a chamada. */
async function manterEcraLigado(): Promise<void> {
  const esta = vez
  try {
    const trinco = await (navigator as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')
    if (esta === vez) ecraLigado = trinco ?? null
    else await trinco?.release()
  } catch {
    // não suportado ou bateria fraca
  }
}

async function receberSinal(s: Sinal): Promise<void> {
  await pronta
  const pc = ligacao
  if (!pc) return
  if ('oferta' in s) {
    await pc.setRemoteDescription(s.oferta)
    await pc.setLocalDescription(await pc.createAnswer())
    enviarSinal({ resposta: pc.localDescription!.toJSON(), n: s.n })
  } else if ('resposta' in s) {
    // Resposta a uma oferta já substituída por outra.
    if (s.n === nOferta && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(s.resposta)
  } else {
    await pc.addIceCandidate(s.caminho)
  }
}

function aoReceber(e: EventoChamada): void {
  const atual = chamada.value
  if (e.tipo === 'chamada') {
    // Já ocupado neste dispositivo (a ligar a alguém): os outros da conta continuam a tocar.
    if ((atual.fase !== 'livre' && atual.fase !== 'terminada') || !podeLigar()) return
    comecar('a-receber', e.de, e.id)
    // Na app Android em segundo plano toca o telemóvel, não a página.
    if (!nativo() || document.visibilityState === 'visible') tocarToque('a-receber')
    void atenderSePedido()
    return
  }
  if (e.tipo === 'estado') {
    // O fim chegou enquanto o canal esteve em baixo. Com som, manda a própria ligação.
    const aTocar = atual.fase === 'a-receber' || atual.fase === 'a-ligar'
    if (aTocar && atual.id && !e.ids.includes(atual.id)) limpar('terminada')
    return
  }
  if (atual.fase === 'a-ligar' && !atual.id) {
    // O evento chegou antes da resposta ao pedido de ligar: espera pelo id.
    adiados.push(e)
    return
  }
  if (e.id !== atual.id) return
  if (e.tipo === 'fim') limpar(e.motivo === 'outro-dispositivo' ? null : e.motivo)
  else if (e.tipo === 'atendida') atendida()
  else fila = fila.then(() => receberSinal(e.dados as Sinal)).catch(() => {})
}

let iceDaChamada: RTCIceServer[] = []
let adiados: EventoChamada[] = []
function atendida(): void {
  if (chamada.value.fase !== 'a-ligar' || !microfone) return
  pararToque()
  criarLigacao(iceDaChamada, microfone)
  void oferecer().catch(() => {})
}

async function ligar(contacto: NonNullable<EstadoChamada['contacto']>): Promise<void> {
  if (chamada.value.fase !== 'livre' && chamada.value.fase !== 'terminada') return
  prepararAltifalante()
  comecar('a-ligar', { id: contacto.id, nome: contacto.nome, admin: contacto.admin }, null)
  const esta = vez
  useState<number | null>('pm.mensagens.a-tocar').value = null
  try {
    const som = await pedirMicrofone()
    if (esta !== vez) return largarMicrofone(som)
    microfone = som
    const r = await pedir<{ id: string; toca: boolean; iceServers: RTCIceServer[] }>('', { para: contacto.id })
    // Cancelada enquanto o pedido corria.
    if (esta !== vez) return void pedir(`/${r.id}/terminar`).catch(() => {})
    iceDaChamada = r.iceServers
    chamada.value = { ...chamada.value, id: r.id, toca: r.toca }
    tocarToque('a-ligar')
    for (const e of adiados.splice(0)) aoReceber(e)
  } catch (e) {
    if (esta === vez) limpar(null, mensagemDeErro(e))
  }
}

async function atender(): Promise<void> {
  const { id, fase } = chamada.value
  if (fase !== 'a-receber' || !id) return
  prepararAltifalante()
  const esta = vez
  pararToque()
  chamada.value = { ...chamada.value, fase: 'a-estabelecer' }
  useState<number | null>('pm.mensagens.a-tocar').value = null
  try {
    const som = await pedirMicrofone()
    if (esta !== vez) return largarMicrofone(som)
    microfone = som
    const { iceServers } = await pedir<{ iceServers: RTCIceServer[] }>(`/${id}/atender`)
    if (esta !== vez) return void pedir(`/${id}/terminar`).catch(() => {})
    criarLigacao(iceServers, som)
  } catch (e) {
    if (esta !== vez) return
    void pedir(`/${id}/terminar`).catch(() => {})
    limpar(null, mensagemDeErro(e))
  }
}

/** A pessoa tocou em «Atender» no aviso (`public/push-sw.js`): atende sem perguntar outra vez. */
export async function atenderSePedido(): Promise<void> {
  const { id, fase } = chamada.value
  if (fase !== 'a-receber') return
  const ponte = nativo()
  if (ponte) {
    if (ponte.pedidoAtender() === id) await atender()
    return
  }
  try {
    const cache = await caches.open('pm-chamada')
    const pedido = await cache.match('/atender')
    if (!pedido) return
    await cache.delete('/atender')
    if ((await pedido.text()) === id && chamada.value.id === id) await atender()
  } catch {
    // sem cache (ligação não segura): atende-se no ecrã da chamada
  }
}

/** Desliga, cancela ou recusa, conforme a fase. */
async function desligar(motivo: FimChamada | null = null): Promise<void> {
  const { id, fase } = chamada.value
  if (fase === 'terminada') {
    clearTimeout(relogioFim)
    chamada.value = { ...LIVRE }
    return
  }
  if (fase === 'livre') return
  limpar(motivo ?? (fase === 'em-curso' || fase === 'a-estabelecer' ? 'terminada' : null))
  if (id) await pedir(`/${id}/terminar`).catch(() => {})
}

function alternarMudo(): void {
  const mudo = !chamada.value.mudo
  microfone?.getAudioTracks().forEach((f) => (f.enabled = !mudo))
  chamada.value = { ...chamada.value, mudo }
}

/** Abre (ou refaz) o canal por onde chegam as chamadas. */
export function abrirCanalChamadas(): void {
  if (canal && canal.readyState !== EventSource.CLOSED) return
  canal = new EventSource(`/api/chamadas/eventos?cliente=${cliente}`)
  canal.onmessage = (m) => aoReceber(JSON.parse(m.data) as EventoChamada)
}

/**
 * App Android de volta ao ecrã por causa de uma chamada: o canal pode ter ficado morto em
 * segundo plano, sem o browser dar por isso. Um novo volta a receber a chamada a tocar.
 */
export function retomarChamadas(): void {
  if (chamada.value.fase === 'a-receber') {
    tocarToque('a-receber')
    void atenderSePedido()
  } else if (chamada.value.fase === 'livre' && canal) {
    canal.close()
    canal = null
    abrirCanalChamadas()
  }
}

export function fecharCanalChamadas(): void {
  canal?.close()
  canal = null
  if (chamada.value.fase !== 'livre') void desligar()
}

/** A página vai fechar: avisa o servidor (um pedido normal seria cancelado). */
export function desligarAoSair(): void {
  const { id, fase } = chamada.value
  // Quem está só a ser chamado não recusa por fechar a página: os outros dispositivos tocam.
  if (!id || fase === 'a-receber' || fase === 'terminada') return
  navigator.sendBeacon(`/api/chamadas/${id}/terminar`, new Blob([JSON.stringify({ cliente })], { type: 'application/json' }))
}

export function useChamada() {
  return { chamada: readonly(chamada), ligar, atender, desligar, alternarMudo }
}
