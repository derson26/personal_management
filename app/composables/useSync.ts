/**
 * Sincronização central (réplica do servidor).
 *
 * Cada dispositivo emparelhado tem uma réplica local (para consulta offline).
 * A sincronização consiste em descarregar a BD central do código de partilha e
 * carregá-la na réplica local. As escritas (emparelhado + online) vão
 * diretamente para a base central via `cliente.ts`.
 */
import { ref } from 'vue'
import { sincronizarReplica } from '~/db/cliente'
import { registarBloqueio, marcarParAEscrever } from './useBloqueioEscrita'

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

/** Notifica a UI de uma sincronização concluída. */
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

/** Sincroniza: descarrega a BD central e carrega-a na réplica local. */
async function sincronizar(sala: string, _souIniciador: boolean) {
  garantirSala(sala)
  definirEstado(sala, 'a-ligar')
  try {
    await sincronizarReplica(sala)
    definirEstado(sala, 'ligado')
    localStorage.setItem(CHAVE_JA_SINCRONIZOU, 'sim')
    notificarSincronizacao('Sincronização concluída.')
  } catch (err) {
    console.error('[sync] falha', sala, err)
    definirErro(sala, err instanceof Error ? err.message : String(err))
  }
}

// A réplica é refrescada no `enviarServidor` após cada escrita; não há mais
// o gatilho de eventos P2P.
registarBloqueio(() => {}, async () => {})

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
  /** Regista um par (para conhecer as salas). */
  function presenca(sala: string, _souIniciador: boolean) {
    garantirSala(sala)
  }

  return { conexoes, presenca, sincronizar, parar, remover }
}
