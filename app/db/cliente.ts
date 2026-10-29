import DbWorker from './db.worker?worker'
import type { Linha } from './repositorio'
import { bloqueado, executarComBloqueio } from '~/composables/useBloqueioEscrita'
import { obterConexao, notificarDadosAlterados } from './contexto-conexao'

export type Filtros = Record<string, unknown>
export type Corpo = Record<string, unknown>
export type { Linha }

type Resposta = {
  tipo: 'resultado'
  id: number
  linhas?: Linha[]
  eventos?: Linha[]
  linha?: Linha
  mudancas?: number
  ok?: boolean
  erro?: string
  resgatado?: number
  movimento?: Linha
  origem?: Linha
  destino?: Linha
  gasto?: Linha | null
  bytes?: Uint8Array
  contas?: number
  encriptada?: boolean
  bloqueada?: boolean
  chaveRecuperacao?: string
  historico?: { tipo: string; data: string }[]
  temDados?: boolean
}

let worker: Worker | null = null
let proximoId = 0
const pendentes = new Map<number, (resposta: Resposta) => void>()

function obterWorker(): Worker {
  if (!worker) {
    worker = new DbWorker()
    worker.onmessage = (evento: MessageEvent<Resposta>) => {
      const mensagem = evento.data

      if (mensagem.tipo === 'resultado') {
        const resolver = pendentes.get(mensagem.id)
        if (resolver) {
          pendentes.delete(mensagem.id)
          resolver(mensagem)
        }
      }
    }
  }
  return worker
}

function enviarWorker(mensagem: Record<string, unknown>): Promise<Resposta> {
  const id = ++proximoId
  return new Promise((resolver) => {
    pendentes.set(id, resolver)
    obterWorker().postMessage({ ...mensagem, id })
  })
}

// Operações de escrita que vão para a base central quando emparelhado.
const ESCRITAS_SERVIDOR = new Set([
  'criar',
  'atualizar',
  'remover',
  'investir',
  'resgatar',
  'transferencia',
])
function ehEscritaServidor(tipo: unknown): boolean {
  return typeof tipo === 'string' && ESCRITAS_SERVIDOR.has(tipo)
}

// Leituras de recursos que, quando emparelhado + online, vão à base central
// (fonte de verdade) em vez da réplica local — assim os dados não "desaparecem"
// por causa de uma réplica desatualizada.
const LEITURAS_SERVIDOR = new Set(['listar', 'obter'])

function obterParesEstado(): { id: string }[] {
  return obterConexao().pares
}

function obterOnline(): boolean {
  return obterConexao().online
}

/** Código de partilha do grupo (chave da BD central). */
export function obterCodigoPartilha(): string {
  return obterConexao().codigoPartilha
}

/** Descarrega a BD central completa e carrega-a na réplica local. */
export async function sincronizarReplica(codigo: string): Promise<void> {
  // 1. Funde os eventos locais na BD central (merge) — preserva os dados criados
  //    antes de emparelhar. Idempotente (dedup por `id_evento` no servidor).
  await enviarEventosLocais(codigo)

  // 2. Descarrega a BD central (agora com os dados fundidos).
  let resposta = await $fetch<{ bytes: string | null }>('/api/bd', {
    method: 'POST',
    body: { codigo, tipo: 'exportar' },
  })

  // Fallback: se a BD central ainda não existe (ex.: dados sem eventos), importa
  // a BD local inteira — mas só se tiver dados, para um dispositivo vazio não se
  // tornar a fonte e apagar dados dos outros.
  if (!resposta.bytes && (await localTemDados())) {
    const bytesLocais = await exportar()
    await $fetch('/api/bd', {
      method: 'POST',
      body: { codigo, tipo: 'importar', bytes: bytesParaBase64(bytesLocais) },
    })
    resposta = await $fetch<{ bytes: string | null }>('/api/bd', {
      method: 'POST',
      body: { codigo, tipo: 'exportar' },
    })
  }

  if (!resposta.bytes) return
  const bytes = Uint8Array.from(atob(resposta.bytes), (c) => c.charCodeAt(0))
  await enviarWorker({ tipo: 'restaurar', bytes })
  notificarDadosAlterados()
}

/** Envia os eventos locais para a BD central (fusão dos dados antes de emparelhar). */
async function enviarEventosLocais(codigo: string): Promise<void> {
  const eventos = await listarEventos(0)
  if (!eventos.length) return
  await $fetch('/api/bd', {
    method: 'POST',
    body: { codigo, tipo: 'aplicar-eventos', eventos },
  })
}

/** Verdadeiro se a BD local tem registos (contas ou planos). */
async function localTemDados(): Promise<boolean> {
  const resposta = await enviarWorker({ tipo: 'tem-dados' })
  return resposta.temDados === true
}

function bytesParaBase64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i++) binario += String.fromCharCode(bytes[i])
  return btoa(binario)
}

/** Versão (mtime) da BD central — para o polling da sincronização automática. */
export async function obterVersao(codigo: string): Promise<number> {
  const resposta = await $fetch<{ versao: number }>('/api/bd', {
    method: 'POST',
    body: { codigo, tipo: 'versao' },
  })
  return resposta.versao ?? 0
}

/** Envia uma operação à base central e refresca a réplica local. */
async function enviarServidor(mensagem: Record<string, unknown>): Promise<Resposta> {
  const codigo = obterCodigoPartilha()
  const resposta = await $fetch<Resposta>('/api/bd', {
    method: 'POST',
    body: { codigo, ...mensagem },
  })
  // Após uma escrita, refresca a réplica local (para a consulta offline).
  if (ehEscritaServidor(mensagem.tipo)) {
    await sincronizarReplica(codigo)
  }
  return resposta
}

/** Encaminha uma mensagem: escrita emparelhada vai ao servidor; leitura à réplica. */
async function enviar(mensagem: Record<string, unknown>): Promise<Resposta> {
  const emparelhado = obterParesEstado().length > 0
  if (!emparelhado) return enviarWorker(mensagem)

  // Escrita: exige estar online (emparelhado + offline = só-leitura).
  if (ehEscritaServidor(mensagem.tipo)) {
    if (!obterOnline()) {
      throw new Error('Sem internet — modo só-leitura. A escrita está desativada.')
    }
    return enviarServidor(mensagem)
  }

  // Leitura de recursos: online lê do servidor (fonte de verdade); offline lê da réplica.
  if (LEITURAS_SERVIDOR.has(mensagem.tipo) && obterOnline()) {
    return enviarServidor(mensagem)
  }

  return enviarWorker(mensagem)
}

function lancarErro(resposta: Resposta): void {
  if (resposta.erro) throw new Error(resposta.erro)
}

/** Bloqueia operações de escrita quando o dispositivo está emparelhado e offline. */
function garantirEscrita(): void {
  const { online, pares } = obterConexao()
  if (pares.length > 0 && !online) {
    throw new Error('Sem internet — modo só-leitura. A escrita está desativada.')
  }
  if (bloqueado()) {
    throw new Error('O outro dispositivo está a escrever. Aguarda e tenta de novo.')
  }
}

// --- CRUD de alto nível (fonte de dados local via worker) --------------------

/** Lista linhas de um recurso (filtros permitidos pela whitelist do repositório). */
export async function listar(recurso: string, filtros: Filtros = {}): Promise<Linha[]> {
  const resposta = await enviar({ tipo: 'listar', recurso, filtros })
  lancarErro(resposta)
  return resposta.linhas ?? []
}

/** Obtém uma linha por chave. */
export async function obter(recurso: string, chave: string | number): Promise<Linha> {
  const resposta = await enviar({ tipo: 'obter', recurso, chave })
  lancarErro(resposta)
  return resposta.linha!
}

/** Cria e devolve o registo criado. */
export async function criar(recurso: string, corpo: Corpo): Promise<Linha> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'criar', recurso, corpo }))
  lancarErro(resposta)
  return resposta.linha!
}

/** Atualiza campos enviados e devolve o registo. */
export async function atualizar(recurso: string, chave: string | number, corpo: Corpo): Promise<Linha> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'atualizar', recurso, chave, corpo }))
  lancarErro(resposta)
  return resposta.linha!
}

/** Remove um registo (a BD recusa se houver dependências). */
export async function remover(recurso: string, chave: string | number): Promise<{ ok: boolean }> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'remover', recurso, chave }))
  lancarErro(resposta)
  return { ok: resposta.ok ?? true }
}

// --- Operações financeiras de alto nível --------------------------------------

export type ResultadoInvestir = { ok: boolean }
export type ResultadoResgatar = { ok: boolean; resgatado: number; movimento: Linha }
export type ResultadoTransferencia = {
  ok: boolean
  origem: Linha
  destino: Linha
  gasto: Linha | null
}

/** Investe em ações numa conta de investimento (decrementa saldo, incrementa investido). */
export async function investir(corpo: Corpo): Promise<ResultadoInvestir> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'investir', corpo }))
  lancarErro(resposta)
  return { ok: resposta.ok ?? true }
}

/** Resgata (total ou parcialmente) o valor investido de uma conta de investimento. */
export async function resgatar(corpo: Corpo): Promise<ResultadoResgatar> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'resgatar', corpo }))
  lancarErro(resposta)
  return { ok: true, resgatado: resposta.resgatado ?? 0, movimento: resposta.movimento! }
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export async function transferencia(corpo: Corpo): Promise<ResultadoTransferencia> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'transferencia', corpo }))
  lancarErro(resposta)
  return {
    ok: true,
    origem: resposta.origem!,
    destino: resposta.destino!,
    gasto: resposta.gasto ?? null,
  }
}

// --- Acesso SQL de baixo nível ----------------------------------------------

/** Executa uma query (SELECT) e devolve as linhas. */
export async function consultar(sql: string, params: unknown[] = []): Promise<Linha[]> {
  const resposta = await enviar({ tipo: 'query', sql, params })
  lancarErro(resposta)
  return resposta.linhas ?? []
}

/** Executa um statement (INSERT/UPDATE/DELETE) e devolve o nº de linhas afetadas. */
export async function executar(sql: string, params: unknown[] = []): Promise<number> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviar({ tipo: 'exec', sql, params }))
  lancarErro(resposta)
  return resposta.mudancas ?? 0
}

/** Persiste a base de dados no OPFS (as mutações já persistem automaticamente). */
export async function salvar(): Promise<void> {
  await enviar({ tipo: 'salvar' })
}

/** Define o offset de IDs deste dispositivo (evita colisões na sincronização P2P). */
export async function definirBase(offset: number): Promise<void> {
  const resposta = await enviar({ tipo: 'definir-base', offset })
  lancarErro(resposta)
}

/** Faz um snapshot (backup) da base de dados atual para o ficheiro de backup. */
export async function fazerBackup(): Promise<void> {
  const resposta = await enviar({ tipo: 'fazer-backup' })
  lancarErro(resposta)
}

/** Devolve o histórico de backups/restauros automáticos. */
export async function listarHistorico(): Promise<{ tipo: string; data: string }[]> {
  const resposta = await enviar({ tipo: 'listar-historico' })
  lancarErro(resposta)
  return resposta.historico ?? []
}

/** Lista eventos de sincronização com ID superior a `depoisDe` (ordem crescente). */
export async function listarEventos(depoisDe: number): Promise<Linha[]> {
  const resposta = await enviar({ tipo: 'listar-eventos', depoisDe })
  lancarErro(resposta)
  return resposta.eventos ?? []
}

/** Aplica eventos recebidos de outro dispositivo (fusão local). */
export async function aplicarEventos(eventos: Linha[]): Promise<void> {
  const resposta = await enviar({ tipo: 'aplicar-eventos', eventos })
  lancarErro(resposta)
}

// --- Backup / reset ----------------------------------------------------------

/** Devolve o conteúdo atual da BD (cópia SQLite) para descarregar como backup. */
export async function exportar(): Promise<Uint8Array> {
  const resposta = await enviar({ tipo: 'exportar' })
  lancarErro(resposta)
  return resposta.bytes!
}

/** Substitui a BD atual pelo conteúdo de um ficheiro de backup (valida antes). */
export async function restaurar(bytes: Uint8Array): Promise<{ ok: boolean; contas: number }> {
  const resposta = await enviar({ tipo: 'restaurar', bytes })
  lancarErro(resposta)
  return { ok: resposta.ok ?? true, contas: resposta.contas ?? 0 }
}

/** Apaga todos os dados e cria uma BD nova e vazia (aplica o schema base). */
export async function apagar(): Promise<void> {
  const resposta = await enviar({ tipo: 'apagar' })
  lancarErro(resposta)
}

/** Apaga tudo exceto as contas bancárias; se `zerar`, remove também saldo/extrato. */
export async function apagarMantendoContas(zerar: boolean): Promise<void> {
  garantirEscrita()
  const resposta = await enviar({ tipo: 'apagar-mantendo-contas', zerar })
  lancarErro(resposta)
}

// --- Segurança (password / encriptação) --------------------------------------

/** Indica se a BD tem password (está encriptada) e se está bloqueada (por desbloquear). */
export async function estado(): Promise<{ encriptada: boolean; bloqueada: boolean }> {
  const resposta = await enviar({ tipo: 'estado' })
  lancarErro(resposta)
  return {
    encriptada: resposta.encriptada ?? false,
    bloqueada: resposta.bloqueada ?? false,
  }
}

/** Desbloqueia a BD com o PIN (deriva a chave e desencripta). */
export async function desbloquear(password: string): Promise<void> {
  const resposta = await enviar({ tipo: 'desbloquear', password })
  lancarErro(resposta)
}

/** Recupera a BD com a chave de recuperação (sem o PIN). Depois usa definirPinNovo. */
export async function recuperar(chaveRecuperacao: string): Promise<void> {
  const resposta = await enviar({ tipo: 'recuperar', chaveRecuperacao })
  lancarErro(resposta)
}

/** Define o PIN (quando ainda não existe), encripta a BD e devolve a chave de recuperação. */
export async function definirPassword(password: string): Promise<{ chaveRecuperacao: string }> {
  const resposta = await enviar({ tipo: 'definir-password', password })
  lancarErro(resposta)
  return { chaveRecuperacao: resposta.chaveRecuperacao ?? '' }
}

/** Altera o PIN (re-embrulha a chave-mestre). A chave de recuperação mantém-se. */
export async function alterarPassword(passwordAtual: string, passwordNova: string): Promise<void> {
  const resposta = await enviar({ tipo: 'alterar-password', passwordAtual, passwordNova })
  lancarErro(resposta)
}

/** Define um PIN novo após a recuperação (sem exigir o PIN antigo). */
export async function definirPinNovo(password: string): Promise<void> {
  const resposta = await enviar({ tipo: 'definir-pin-novo', password })
  lancarErro(resposta)
}

/** Remove o PIN (a BD volta a ficar sem encriptação). */
export async function removerPassword(passwordAtual: string): Promise<void> {
  const resposta = await enviar({ tipo: 'remover-password', passwordAtual })
  lancarErro(resposta)
}

/** Bloqueia a BD (limpa a chave da memória); o próximo acesso exige desbloquear. */
export async function bloquear(): Promise<void> {
  const resposta = await enviar({ tipo: 'bloquear' })
  lancarErro(resposta)
}
