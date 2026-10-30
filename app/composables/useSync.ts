/**
 * Sincronização zero-knowledge (eventos cifrados).
 *
 * Todos os dispositivos do mesmo grupo (emparelhados entre si) partilham uma
 * sala de eventos identificada pelo código de partilha do grupo. As escritas
 * vão sempre para a réplica local (offline-first) e a sincronização empurra e
 * aplica os eventos cifrados via `/api/sync`. O servidor nunca vê os dados.
 */
import { ref } from 'vue'
import { sincronizar as sincronizarEventos, obterCodigoPartilha } from '~/db/cliente'
import { registarBloqueio, marcarParAEscrever } from './useBloqueioEscrita'
import { CHAVE_AVISO_SINCRONIZACAO } from '~/utils/chaves'
import { baseAcessivel } from '~/utils/desbloqueio'

export type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

// Estado reativo por código de partilha (grupo) — para a UI.
const conexoes = ref<Record<string, { estado: EstadoSync; erro: string }>>({})

// Códigos de partilha (grupos) conhecidos.
const salas = new Set<string>()

function definirEstado(sala: string, estado: EstadoSync, erro = '') {
  conexoes.value = { ...conexoes.value, [sala]: { estado, erro } }
}

function definirErro(sala: string, msg: string) {
  definirEstado(sala, 'erro', msg)
}

/** Notifica a UI de uma sincronização concluída. */
function notificarSincronizacao(mensagem: string) {
  const aviso = useState<{ mensagem: string; id: number }>(CHAVE_AVISO_SINCRONIZACAO, () => ({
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

/** Regista o grupo atual (para a UI mostrar o estado de sincronização). */
function presenca() {
  const codigo = obterCodigoPartilha()
  if (codigo) garantirSala(codigo)
}

/** Sincroniza o grupo: empurra e aplica os eventos cifrados. */
async function sincronizar() {
  const codigo = obterCodigoPartilha()
  if (!codigo) return
  // Com PIN e sessão bloqueada a base local não está acessível: não sincroniza
  // (nem marca erro) — a sincronização acontece após o desbloqueio.
  if (!(await baseAcessivel())) return
  garantirSala(codigo)
  definirEstado(codigo, 'a-ligar')
  try {
    await sincronizarEventos()
    definirEstado(codigo, 'ligado')
    notificarSincronizacao('Sincronização concluída.')
  } catch (err) {
    console.error('[sync] falha', codigo, err)
    definirErro(codigo, err instanceof Error ? err.message : String(err))
  }
}

// Após cada escrita local, empurra os eventos em segundo plano. O erro é
// silencioso: a escrita já foi persistida localmente e a sincronização volta a
// tentar no próximo ciclo — nunca faz falhar a escrita por falta de rede.
registarBloqueio(
  () => {},
  async () => {
    try {
      await sincronizarEventos()
    } catch {
      // silencioso (a próxima sincronização tenta de novo)
    }
  },
)

/** Reseta o estado da UI. */
function parar() {
  for (const s of [...salas]) definirEstado(s, 'desligado')
}

/** Remove o estado do grupo atual (após desemparelhar). */
function remover() {
  const codigo = obterCodigoPartilha()
  if (codigo) {
    salas.delete(codigo)
    const novo = { ...conexoes.value }
    delete novo[codigo]
    conexoes.value = novo
  }
  marcarParAEscrever(false)
}

export function useSync() {
  return { conexoes, presenca, sincronizar, parar, remover }
}
