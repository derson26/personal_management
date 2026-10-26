/**
 * Sincronização P2P via WebRTC DataChannel + sinalização WebSocket.
 *
 * É um singleton: o plugin (sincronização automática ao abrir/reconectar) e a
 * página Conexão partilham a mesma ligação.
 */
import { ref } from 'vue'
import { listarEventos, aplicarEventos } from '~/db/cliente'
import type { Linha } from '~/db/repositorio'

export type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

const STUN = 'stun:stun.l.google.com:19302'
const CHAVE_ULTIMO = 'pm.sync.ultimo'
export const CHAVE_JA_SINCRONIZOU = 'pm.sync.jaFeita'

type MensagemP2P =
  | { tipo: 'sync-request'; lastEventId: number }
  | { tipo: 'sync-eventos'; eventos: Linha[] }

type MensagemSinalizacao =
  | { tipo: 'par-encontrado' }
  | { tipo: 'par-saiu' }
  | { tipo: 'oferta'; sdp: RTCSessionDescriptionInit }
  | { tipo: 'resposta'; sdp: RTCSessionDescriptionInit }
  | { tipo: 'ice'; candidato: RTCIceCandidateInit }

// Estado partilhado (singleton).
const estado = ref<EstadoSync>('desligado')
const erro = ref('')

let pc: RTCPeerConnection | null = null
let canal: RTCDataChannel | null = null
let ws: WebSocket | null = null
let parado = false
let sala = ''
let ofertaCriada = false

function definirErro(msg: string) {
  erro.value = msg
  estado.value = 'erro'
}

function criarWebSocket(): WebSocket {
  const protocolo = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(`${protocolo}//${window.location.host}/api/ws`)
}

export function useSync() {
  async function sincronizar(salaAlvo: string, souIniciador: boolean) {
    parado = false
    ofertaCriada = false
    sala = salaAlvo
    estado.value = 'a-ligar'
    erro.value = ''

    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] })

      if (souIniciador) {
        canal = pc.createDataChannel('sync')
        configurarCanal(canal)
      } else {
        pc.ondatachannel = (e) => configurarCanal(e.channel)
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ tipo: 'ice', candidato: e.candidate }))
        }
      }

      ws = criarWebSocket()
      ws.onopen = () => ws?.send(JSON.stringify({ tipo: 'entrar', sala }))
      ws.onmessage = (e) => {
        if (parado) return
        try {
          lidarSinalizacao(JSON.parse(e.data), souIniciador)
        } catch (err) {
          definirErro(err instanceof Error ? err.message : String(err))
        }
      }
      ws.onclose = () => {
        if (!parado && estado.value !== 'ligado') definirErro('Sinalização fechada.')
      }
    } catch (e) {
      definirErro(e instanceof Error ? e.message : String(e))
      parar()
    }
  }

  function configurarCanal(c: RTCDataChannel) {
    canal = c
    c.onopen = () => {
      estado.value = 'ligado'
      localStorage.setItem(CHAVE_JA_SINCRONIZOU, 'sim')
      iniciarSync()
    }
    c.onmessage = (e) => lidarMensagemP2P(e.data)
  }

  async function lidarSinalizacao(dados: MensagemSinalizacao, souIniciador: boolean) {
    if (dados.tipo === 'par-encontrado' && souIniciador && !ofertaCriada) {
      ofertaCriada = true
      const oferta = await pc!.createOffer()
      await pc!.setLocalDescription(oferta)
      ws?.send(JSON.stringify({ tipo: 'oferta', sdp: pc!.localDescription }))
    } else if (dados.tipo === 'oferta' && !souIniciador) {
      await pc!.setRemoteDescription(dados.sdp)
      const resposta = await pc!.createAnswer()
      await pc!.setLocalDescription(resposta)
      ws?.send(JSON.stringify({ tipo: 'resposta', sdp: pc!.localDescription }))
    } else if (dados.tipo === 'resposta' && souIniciador) {
      await pc!.setRemoteDescription(dados.sdp)
    } else if (dados.tipo === 'ice') {
      await pc!.addIceCandidate(dados.candidato)
    }
  }

  async function iniciarSync() {
    const ultimo = Number(localStorage.getItem(CHAVE_ULTIMO) ?? 0)
    canal?.send(JSON.stringify({ tipo: 'sync-request', lastEventId: ultimo }))
  }

  async function lidarMensagemP2P(dados: string) {
    try {
      const msg = JSON.parse(dados) as MensagemP2P
      if (msg.tipo === 'sync-request') {
        const eventos = await listarEventos(msg.lastEventId)
        canal?.send(JSON.stringify({ tipo: 'sync-eventos', eventos }))
      } else if (msg.tipo === 'sync-eventos') {
        if (msg.eventos.length) {
          await aplicarEventos(msg.eventos)
          const novoUltimo = Math.max(...msg.eventos.map((e) => Number(e.id_evento)))
          localStorage.setItem(CHAVE_ULTIMO, String(novoUltimo))
        }
      }
    } catch (e) {
      definirErro(e instanceof Error ? e.message : String(e))
    }
  }

  function parar() {
    parado = true
    canal?.close()
    pc?.close()
    ws?.close()
    canal = null
    pc = null
    ws = null
    estado.value = 'desligado'
  }

  return { estado, erro, sincronizar, parar }
}
