/**
 * Sincronização central encriptada (base de dados central).
 *
 * Em vez de WebRTC/WebSocket P2P, cada dispositivo envia os seus eventos para
 * uma base central no servidor (via HTTP) e lê de volta todos os eventos da
 * sala. Os eventos vão cifrados ponta-a-ponta (ECDH + AES-GCM): o servidor só
 * vê o `id_evento` e o `payload` cifrado.
 *
 * A sincronização passa a ser assíncrona — um dispositivo envia e o outro lê
 * quando estiver online (não é preciso os dois online ao mesmo tempo).
 */
import { ref } from 'vue'
import { listarEventos, aplicarEventos } from '~/db/cliente'
import type { Linha } from '~/db/repositorio'
import { registarBloqueio, marcarParAEscrever } from './useBloqueioEscrita'
import { obterEstado } from './useConexao'
import {
  obterChavePublica,
  derivarChaveAes,
  encriptarSync,
  desencriptarSync,
} from '~/utils/cifra-sync'

export type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

export const CHAVE_JA_SINCRONIZOU = 'pm.sync.jaFeita'

// Estado reativo por sala (para a UI).
const conexoes = ref<Record<string, { estado: EstadoSync; erro: string }>>({})

// Salas conhecidas (pares emparelhados).
const salas = new Set<string>()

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

function garantirSala(sala: string) {
  if (!salas.has(sala)) {
    salas.add(sala)
    definirEstado(sala, 'desligado')
  }
}

/** Devolve o ID do par a partir da sala (`a:b` ordenado). */
function idDoPar(sala: string): string {
  const meuId = localStorage.getItem('pm.dispositivo') ?? ''
  const [a, b] = sala.split(':')
  return a === meuId ? b : a
}

/** Guarda a minha chave pública e devolve a chave AES partilhada com o par. */
async function garantirChave(sala: string): Promise<CryptoKey> {
  const meuId = localStorage.getItem('pm.dispositivo') ?? ''
  const parId = idDoPar(sala)

  // Guarda a minha chave pública (para o par conseguir derivar a chave).
  const minhaChave = await obterChavePublica()
  await $fetch('/api/conexao/chave-publica', {
    method: 'POST',
    body: { id: meuId, chavePublica: minhaChave },
  })

  // Lê a chave pública do par e deriva a chave partilhada.
  const estado = await obterEstado(parId)
  const chavePublicaPar = estado.dispositivo?.chave_publica
  if (!chavePublicaPar) {
    throw new Error('O outro dispositivo ainda não partilhou a chave de sincronização.')
  }
  return derivarChaveAes(chavePublicaPar)
}

type RespostaSync = { eventos: { id_evento: number; seq: number; payload: string }[] }

/** Sincroniza (push + pull) com um par. */
async function sincronizar(sala: string, _souIniciador: boolean) {
  garantirSala(sala)
  const meuId = localStorage.getItem('pm.dispositivo') ?? ''
  if (!meuId) return

  definirEstado(sala, 'a-ligar')
  try {
    const chaveAes = await garantirChave(sala)

    // Cifra os meus eventos locais.
    const eventosLocais = await listarEventos(0)
    const paraEnviar = []
    for (const e of eventosLocais) {
      paraEnviar.push({
        id_evento: Number(e.id_evento),
        payload: await encriptarSync(
          JSON.stringify({ tipo: e.tipo, recurso: e.recurso, chave: e.chave, dados: e.dados }),
          chaveAes,
        ),
      })
    }

    // Push + pull (o servidor devolve todos os eventos da sala).
    const resposta = await $fetch<RespostaSync>('/api/sync', {
      method: 'POST',
      body: { id: meuId, sala, eventos: paraEnviar },
    })

    // Desencripta e aplica os eventos recebidos (dedup por id_evento).
    const paraAplicar: Linha[] = []
    for (const r of resposta.eventos) {
      const evento = JSON.parse(await desencriptarSync(r.payload, chaveAes)) as Linha
      paraAplicar.push({ id_evento: r.id_evento, ...evento })
    }
    if (paraAplicar.length) {
      await aplicarEventos(paraAplicar)
      notificarSincronizacao(
        `Reposição de dados concluída — ${paraAplicar.length} evento(s) sincronizado(s).`,
      )
    }

    definirEstado(sala, 'ligado')
    localStorage.setItem(CHAVE_JA_SINCRONIZOU, 'sim')
  } catch (err) {
    console.error('[sync] falha', sala, err)
    definirErro(sala, err instanceof Error ? err.message : String(err))
  }
}

/** Após uma escrita: envia os meus eventos a todos os pares (fire-and-forget). */
async function sincronizarAposEscrita() {
  for (const sala of salas) {
    await sincronizar(sala, true).catch(() => {})
  }
}

// Regista o gatilho de sincronização pós-escrita (o bloqueio P2P deixou de ser
// necessário com a base central).
registarBloqueio(() => {}, sincronizarAposEscrita)

/** Reseta o estado da UI. */
function parar(sala?: string) {
  const alvos = sala ? [sala] : [...salas]
  for (const s of alvos) definirEstado(s, 'desligado')
}

function remover(sala: string) {
  salas.delete(sala)
  marcarParAEscrever(false)
  const novo = { ...conexoes.value }
  delete novo[sala]
  conexoes.value = novo
}

export function useSync() {
  /** Regista um par (para o gatilho pós-escrita saber as salas). */
  function presenca(sala: string, _souIniciador: boolean) {
    garantirSala(sala)
  }

  return { conexoes, presenca, sincronizar, parar, remover }
}
