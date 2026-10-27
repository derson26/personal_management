/**
 * Sincronização via retransmissão WebSocket + encriptação ponta-a-ponta.
 *
 * Em vez de WebRTC (lento por causa do aperto de mão + travessia de NAT/ICE),
 * os dados de sincronização são retransmitidos pelo WebSocket de presença (que
 * já está ligado). Para o servidor não conseguir ler os dados, os dois
 * dispositivos trocam uma chave pública ECDH e derivam uma chave AES-GCM
 * partilhada — o servidor só retransmite chaves públicas e blobs cifrados.
 *
 * Topologia em estrela: cada par mantém uma presença persistente (WebSocket na
 * sala); o `sincronizar()` pede e envia os eventos nessa sala.
 */
import { ref } from 'vue'
import { listarEventos, aplicarEventos } from '~/db/cliente'
import type { Linha } from '~/db/repositorio'
import { registarBloqueio, marcarParAEscrever } from './useBloqueioEscrita'
import {
  obterChavePublica,
  derivarChaveAes,
  encriptarSync,
  desencriptarSync,
} from '~/utils/cifra-sync'

export type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

export const CHAVE_JA_SINCRONIZOU = 'pm.sync.jaFeita'

type Mensagem =
  | { tipo: 'par-encontrado' }
  | { tipo: 'par-saiu' }
  | { tipo: 'chave-publica'; chave: string }
  | { tipo: 'sync-request'; lastEventId: number }
  | { tipo: 'sync-eventos'; dados: string }
  | { tipo: 'sync-agora' }
  | { tipo: 'bloqueio-escrita' }
  | { tipo: 'desbloqueio-escrita' }

type ConexaoInterna = {
  sala: string
  ws: WebSocket | null
  souIniciador: boolean
  encontrouPar: boolean
  parado: boolean
  chaveAes: CryptoKey | null
  promessaChave: Promise<CryptoKey> | null
  resolverChave: ((chave: CryptoKey) => void) | null
}

// Estado reativo por sala (para a UI).
const conexoes = ref<Record<string, { estado: EstadoSync; erro: string }>>({})

// Ligações internas (presença WebSocket + chave partilhada) por sala.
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
    if (conn.ws?.readyState === WebSocket.OPEN) {
      conn.ws.send(JSON.stringify(mensagem))
    }
  }
}

async function sincronizarAposEscrita() {
  enviarATodos({ tipo: 'sync-agora' })
}

// Regista o broadcast e o gatilho de sincronização no módulo de bloqueio.
registarBloqueio(enviarATodos, sincronizarAposEscrita)

/** Remove tudo (presença + chave) de uma sala. */
function removerConexao(sala: string) {
  const conn = internas.get(sala)
  if (conn) {
    conn.parado = true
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
    souIniciador,
    encontrouPar: false,
    parado: false,
    chaveAes: null,
    promessaChave: null,
    resolverChave: null,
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
      await lidarMensagem(conn, JSON.parse(e.data))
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

/** Garante a chave AES partilhada: envia a minha chave pública e espera a do par. */
function garantirChave(conn: ConexaoInterna): Promise<CryptoKey> {
  if (conn.chaveAes) return Promise.resolve(conn.chaveAes)
  // Partilha a mesma promise entre chamadas concorrentes (evita overwrite do resolver).
  if (conn.promessaChave) return conn.promessaChave
  conn.promessaChave = new Promise((resolver, rejeitar) => {
    conn.resolverChave = resolver
    obterChavePublica()
      .then((chave) => conn.ws?.send(JSON.stringify({ tipo: 'chave-publica', chave })))
      .catch(rejeitar)
    // Timeout de segurança: se o par não responder, liberta a espera.
    setTimeout(() => {
      if (conn.resolverChave) {
        conn.resolverChave = null
        rejeitar(new Error('Não foi possível estabelecer a chave de sincronização.'))
      }
    }, 10_000)
  })
  return conn.promessaChave
}

/** Envia os meus eventos (encriptados) ao par. */
async function enviarEventos(conn: ConexaoInterna) {
  if (!conn.chaveAes) throw new Error('Chave de sincronização indisponível.')
  const eventos = await listarEventos(0)
  const dados = await encriptarSync(JSON.stringify(eventos), conn.chaveAes)
  conn.ws?.send(JSON.stringify({ tipo: 'sync-eventos', dados }))
}

async function lidarMensagem(conn: ConexaoInterna, msg: Mensagem) {
  switch (msg.tipo) {
    case 'par-encontrado':
      conn.encontrouPar = true
      // Ambos os lados recebem `par-encontrado` e disparam a troca de chaves.
      obterChavePublica()
        .then((chave) => conn.ws?.send(JSON.stringify({ tipo: 'chave-publica', chave })))
        .catch(() => {})
      break

    case 'par-saiu':
      conn.encontrouPar = false
      break

    case 'chave-publica': {
      const chaveAes = await derivarChaveAes(msg.chave)
      conn.chaveAes = chaveAes
      conn.promessaChave = null
      conn.resolverChave?.(chaveAes)
      conn.resolverChave = null
      break
    }

    case 'sync-request': {
      // O par pediu os meus eventos: garante a chave e responde (encriptado).
      await garantirChave(conn)
      await enviarEventos(conn)
      break
    }

    case 'sync-eventos': {
      await garantirChave(conn)
      const texto = await desencriptarSync(msg.dados, conn.chaveAes!)
      const eventos = JSON.parse(texto) as Linha[]
      if (eventos.length) {
        await aplicarEventos(eventos)
        notificarSincronizacao(
          `Reposição de dados concluída — ${eventos.length} registo(s) sincronizado(s).`,
        )
      }
      definirEstado(conn.sala, 'ligado')
      localStorage.setItem(CHAVE_JA_SINCRONIZOU, 'sim')
      break
    }

    case 'sync-agora':
      // O par escreveu: faz uma sincronização completa com ele.
      await sincronizar(conn.sala, conn.souIniciador)
      break

    case 'bloqueio-escrita':
      marcarParAEscrever(true)
      break

    case 'desbloqueio-escrita':
      marcarParAEscrever(false)
      break
  }
}

/** Dispara a sincronização (envia os meus eventos e pede os do par). */
async function sincronizar(salaAlvo: string, souIniciador: boolean) {
  const conn = garantirPresenca(salaAlvo, souIniciador)
  if (!conn.encontrouPar) {
    definirErro(salaAlvo, 'O outro dispositivo não está online.')
    return
  }
  definirEstado(salaAlvo, 'a-ligar')
  try {
    await garantirChave(conn)
    // Envia os meus eventos (push) e pede os do par (pull).
    await enviarEventos(conn)
    conn.ws?.send(JSON.stringify({ tipo: 'sync-request', lastEventId: 0 }))
  } catch (err) {
    definirErro(salaAlvo, err instanceof Error ? err.message : String(err))
  }
}

/** Reseta o estado (não há ligação P2P para fechar; a presença mantém-se). */
function parar(sala?: string) {
  const salas = sala ? [sala] : [...internas.keys()]
  for (const s of salas) {
    marcarParAEscrever(false)
    definirEstado(s, 'desligado')
  }
}

export function useSync() {
  /** Ativa a presença de um par (para receber sincronizações automáticas). */
  function presenca(sala: string, souIniciador: boolean) {
    garantirPresenca(sala, souIniciador)
  }

  return { conexoes, presenca, sincronizar, parar, remover: removerConexao }
}
