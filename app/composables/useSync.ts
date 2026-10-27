/**
 * Sincronização P2P via WebRTC DataChannel + sinalização WebSocket.
 *
 * Suporta vários pares (topologia em estrela). Cada par mantém uma "presença"
 * persistente (WebSocket na sala); o `sincronizar()` dispara o aperto de mão
 * WebRTC nessa sala. Assim, quando um dispositivo clica "Sincronizar", os outros
 * dispositivos que estão online (com presença ativa) entram em sincronização
 * automaticamente.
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
  ws: WebSocket | null
  pc: RTCPeerConnection | null
  canal: RTCDataChannel | null
  souIniciador: boolean
  ofertaCriada: boolean
  encontrouPar: boolean
  parado: boolean
}

// Estado reativo por sala (para a UI).
const conexoes = ref<Record<string, { estado: EstadoSync; erro: string }>>({})

// Ligações internas (presença WebSocket + WebRTC) por sala.
const internas = new Map<string, ConexaoInterna>()

function definirEstado(sala: string, estado: EstadoSync, erro = '') {
  conexoes.value = { ...conexoes.value, [sala]: { estado, erro } }
}

function definirErro(sala: string, msg: string) {
  definirEstado(sala, 'erro', msg)
}

/** Notifica a UI de uma sincronização/reposição de dados concluída. */
function notificarSincronizacao(mensagem: string) {
  const aviso = useState<{ mensagem: string; id: number }>('pm.aviso-sincronizacao', () => ({
    mensagem: '',
    id: 0,
  }))
  aviso.value = { mensagem, id: aviso.value.id + 1 }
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

/** Remove tudo (presença + sync) de uma sala. */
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

/** Garante a presença (WebSocket na sala) de um par. Persistente. */
function garantirPresenca(sala: string, souIniciador: boolean): ConexaoInterna {
  const existente = internas.get(sala)
  if (existente) return existente

  const conn: ConexaoInterna = {
    sala,
    ws: null,
    pc: null,
    canal: null,
    souIniciador,
    ofertaCriada: false,
    encontrouPar: false,
    parado: false,
  }

  const ws = criarWebSocket()
  conn.ws = ws
  ws.onopen = () =>
    ws.send(
      JSON.stringify({
        tipo: 'entrar',
        sala,
        dispositivo: localStorage.getItem('pm.dispositivo') ?? '',
      }),
    )
  ws.onmessage = async (e) => {
    if (conn.parado) return
    try {
      await lidarSinalizacao(conn, JSON.parse(e.data))
    } catch (err) {
      definirErro(sala, err instanceof Error ? err.message : String(err))
    }
  }
  ws.onclose = () => {
    if (!conn.parado) removerConexao(sala)
  }

  internas.set(sala, conn)
  definirEstado(sala, 'desligado')
  return conn
}

/** Garante o RTCPeerConnection + DataChannel (criado ao sincronizar). */
function garantirPc(conn: ConexaoInterna) {
  if (conn.pc) return

  const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] })
  conn.pc = pc

  if (conn.souIniciador) {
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

async function criarOferta(conn: ConexaoInterna) {
  conn.ofertaCriada = true
  const oferta = await conn.pc!.createOffer()
  await conn.pc!.setLocalDescription(oferta)
  conn.ws?.send(JSON.stringify({ tipo: 'oferta', sdp: conn.pc!.localDescription }))
}

async function lidarSinalizacao(conn: ConexaoInterna, dados: MensagemSinalizacao) {
  if (dados.tipo === 'par-encontrado') {
    conn.encontrouPar = true
    // Se este lado já ativou o sync e é o iniciador, cria a oferta.
    if (conn.pc && conn.souIniciador && !conn.ofertaCriada) {
      await criarOferta(conn)
    }
  } else if (dados.tipo === 'par-saiu') {
    // O par saiu da sala (ficou offline): deixa de estar disponível.
    conn.encontrouPar = false
  } else if (dados.tipo === 'oferta') {
    if (!conn.souIniciador) {
      // O outro lado pediu sincronização: responde automaticamente.
      garantirPc(conn)
      definirEstado(conn.sala, 'a-ligar')
      await conn.pc!.setRemoteDescription(dados.sdp)
      const resposta = await conn.pc!.createAnswer()
      await conn.pc!.setLocalDescription(resposta)
      conn.ws?.send(JSON.stringify({ tipo: 'resposta', sdp: conn.pc!.localDescription }))
    }
  } else if (dados.tipo === 'resposta') {
    if (conn.souIniciador && conn.pc) {
      await conn.pc.setRemoteDescription(dados.sdp)
    }
  } else if (dados.tipo === 'ice') {
    if (conn.pc) {
      await conn.pc.addIceCandidate(dados.candidato)
    }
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
        notificarSincronizacao(
          `Reposição de dados concluída — ${msg.eventos.length} registo(s) sincronizado(s).`,
        )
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

/** Para a sincronização (WebRTC), mantendo a presença. */
function parar(sala?: string) {
  const salas = sala ? [sala] : [...internas.keys()]
  for (const s of salas) {
    const conn = internas.get(s)
    if (!conn) continue
    conn.canal?.close()
    conn.pc?.close()
    conn.canal = null
    conn.pc = null
    conn.ofertaCriada = false
    // NOTA: não se repõe `encontrouPar` — a presença continua ativa e o par
    // continua na sala; assim, um novo "Sincronizar" volta a criar a oferta.
    marcarParAEscrever(false)
    definirEstado(s, 'desligado')
  }
}

/** Dispara a sincronização (cria o WebRTC e o aperto de mão). */
async function sincronizar(salaAlvo: string, souIniciador: boolean) {
  const conn = garantirPresenca(salaAlvo, souIniciador)
  garantirPc(conn)
  definirEstado(salaAlvo, 'a-ligar')
  if (conn.encontrouPar && conn.souIniciador && !conn.ofertaCriada) {
    try {
      await criarOferta(conn)
    } catch (err) {
      definirErro(salaAlvo, err instanceof Error ? err.message : String(err))
    }
  }
}

export function useSync() {
  /** Ativa a presença de um par (para receber sincronizações automáticas). */
  function presenca(sala: string, souIniciador: boolean) {
    garantirPresenca(sala, souIniciador)
  }

  return { conexoes, presenca, sincronizar, parar, remover: removerConexao }
}
