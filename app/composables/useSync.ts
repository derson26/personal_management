/**
 * Sincronização P2P via WebRTC DataChannel + sinalização WebSocket.
 *
 * Suporta vários pares em simultâneo (topologia em estrela): mantém uma ligação
 * por sala (`a:b`), partilhada entre o plugin (sincronização automática) e a
 * página Conexão.
 */
import { ref } from 'vue'
import { listarEventos, aplicarEventos } from '~/db/cliente'
import type { Linha } from '~/db/repositorio'
import { registarBloqueio, marcarParAEscrever } from './useBloqueioEscrita'

export type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

const STUN = 'stun:stun.l.google.com:19302'
export const CHAVE_JA_SINCRONIZOU = 'pm.sync.jaFeita'

type MensagemP2P =
  | { tipo: 'sync-request'; lastEventId: number }
  | { tipo: 'sync-eventos'; eventos: Linha[] }
  | { tipo: 'sync-agora' }
  | { tipo: 'bloqueio-escrita' }
  | { tipo: 'desbloqueio-escrita' }

type MensagemSinalizacao =
  | { tipo: 'par-encontrado' }
  | { tipo: 'par-saiu' }
  | { tipo: 'oferta'; sdp: RTCSessionDescriptionInit }
  | { tipo: 'resposta'; sdp: RTCSessionDescriptionInit }
  | { tipo: 'ice'; candidato: RTCIceCandidateInit }

type ConexaoInterna = {
  sala: string
  pc: RTCPeerConnection
  canal: RTCDataChannel | null
  ws: WebSocket
  souIniciador: boolean
  ofertaCriada: boolean
  parado: boolean
}

// Estado reativo por sala (para a UI).
const conexoes = ref<Record<string, { estado: EstadoSync; erro: string }>>({})

// Ligações internas (pc/canal/ws) por sala.
const internas = new Map<string, ConexaoInterna>()

function definirEstado(sala: string, estado: EstadoSync, erro = '') {
  conexoes.value = { ...conexoes.value, [sala]: { estado, erro } }
}

function definirErro(sala: string, msg: string) {
  definirEstado(sala, 'erro', msg)
}

function criarWebSocket(): WebSocket {
  const protocolo = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(`${protocolo}//${window.location.host}/api/ws`)
}

/** Envia uma mensagem a todas as ligações abertas (bloqueio/sync pós-escrita). */
function enviarATodos(mensagem: Record<string, unknown>) {
  for (const conn of internas.values()) {
    if (conn.canal?.readyState === 'open') {
      conn.canal.send(JSON.stringify(mensagem))
    }
  }
}

async function sincronizarAposEscrita() {
  enviarATodos({ tipo: 'sync-agora' })
}

// Regista o broadcast e o gatilho de sincronização no módulo de bloqueio.
registarBloqueio(enviarATodos, sincronizarAposEscrita)

function removerConexao(sala: string) {
  const conn = internas.get(sala)
  if (conn) {
    conn.parado = true
    conn.canal?.close()
    conn.pc?.close()
    conn.ws?.close()
    internas.delete(sala)
  }
  marcarParAEscrever(false)
  const novo = { ...conexoes.value }
  delete novo[sala]
  conexoes.value = novo
}

export function useSync() {
  function sincronizar(salaAlvo: string, souIniciador: boolean) {
    removerConexao(salaAlvo)
    definirEstado(salaAlvo, 'a-ligar')

    const conn: ConexaoInterna = {
      sala: salaAlvo,
      pc: null as unknown as RTCPeerConnection,
      canal: null,
      ws: null as unknown as WebSocket,
      souIniciador,
      ofertaCriada: false,
      parado: false,
    }

    try {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] })
      conn.pc = pc

      if (souIniciador) {
        conn.canal = pc.createDataChannel('sync')
        configurarCanal(conn, conn.canal)
      } else {
        pc.ondatachannel = (e) => configurarCanal(conn, e.channel)
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && conn.ws?.readyState === WebSocket.OPEN) {
          conn.ws.send(JSON.stringify({ tipo: 'ice', candidato: e.candidate }))
        }
      }

      const ws = criarWebSocket()
      conn.ws = ws
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            tipo: 'entrar',
            sala: salaAlvo,
            dispositivo: localStorage.getItem('pm.dispositivo') ?? '',
          }),
        )
      ws.onmessage = (e) => {
        if (conn.parado) return
        try {
          lidarSinalizacao(conn, JSON.parse(e.data))
        } catch (err) {
          definirErro(salaAlvo, err instanceof Error ? err.message : String(err))
        }
      }
      ws.onclose = () => {
        if (!conn.parado) removerConexao(salaAlvo)
      }

      internas.set(salaAlvo, conn)
    } catch (e) {
      definirErro(salaAlvo, e instanceof Error ? e.message : String(e))
      removerConexao(salaAlvo)
    }
  }

  function configurarCanal(conn: ConexaoInterna, c: RTCDataChannel) {
    conn.canal = c
    c.onopen = () => {
      definirEstado(conn.sala, 'ligado')
      localStorage.setItem(CHAVE_JA_SINCRONIZOU, 'sim')
      iniciarSync(conn)
    }
    c.onmessage = (e) => lidarMensagemP2P(conn, e.data)
    c.onclose = () => {
      marcarParAEscrever(false)
      if (conn.canal === c) conn.canal = null
    }
  }

  async function lidarSinalizacao(conn: ConexaoInterna, dados: MensagemSinalizacao) {
    if (dados.tipo === 'par-encontrado' && conn.souIniciador && !conn.ofertaCriada) {
      conn.ofertaCriada = true
      const oferta = await conn.pc.createOffer()
      await conn.pc.setLocalDescription(oferta)
      conn.ws.send(JSON.stringify({ tipo: 'oferta', sdp: conn.pc.localDescription }))
    } else if (dados.tipo === 'oferta' && !conn.souIniciador) {
      await conn.pc.setRemoteDescription(dados.sdp)
      const resposta = await conn.pc.createAnswer()
      await conn.pc.setLocalDescription(resposta)
      conn.ws.send(JSON.stringify({ tipo: 'resposta', sdp: conn.pc.localDescription }))
    } else if (dados.tipo === 'resposta' && conn.souIniciador) {
      await conn.pc.setRemoteDescription(dados.sdp)
    } else if (dados.tipo === 'ice') {
      await conn.pc.addIceCandidate(dados.candidato)
    }
  }

  async function iniciarSync(conn: ConexaoInterna) {
    // Sync completa: pede todos os eventos (a dedup por `id_evento` no destino
    // evita re-aplicações e permite o encaminhamento entre pares).
    conn.canal?.send(JSON.stringify({ tipo: 'sync-request', lastEventId: 0 }))
  }

  async function lidarMensagemP2P(conn: ConexaoInterna, dados: string) {
    try {
      const msg = JSON.parse(dados) as MensagemP2P
      if (msg.tipo === 'sync-request') {
        const eventos = await listarEventos(msg.lastEventId)
        conn.canal?.send(JSON.stringify({ tipo: 'sync-eventos', eventos }))
      } else if (msg.tipo === 'sync-eventos') {
        if (msg.eventos.length) {
          await aplicarEventos(msg.eventos)
        }
      } else if (msg.tipo === 'sync-agora') {
        await iniciarSync(conn)
      } else if (msg.tipo === 'bloqueio-escrita') {
        marcarParAEscrever(true)
      } else if (msg.tipo === 'desbloqueio-escrita') {
        marcarParAEscrever(false)
      }
    } catch (e) {
      definirErro(conn.sala, e instanceof Error ? e.message : String(e))
    }
  }

  function parar(sala?: string) {
    if (sala) {
      removerConexao(sala)
    } else {
      for (const s of [...internas.keys()]) removerConexao(s)
    }
  }

  return { conexoes, sincronizar, parar }
}
