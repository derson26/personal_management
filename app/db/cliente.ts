import DbWorker from './db.worker?worker'
import type { Linha } from './repositorio'
import { criarStorage } from './storage'
import type { PedidoStorage } from './storage'

export type Filtros = Record<string, unknown>
export type Corpo = Record<string, unknown>
export type { Linha }

type Resposta = {
  tipo: 'resultado'
  id: number
  linhas?: Linha[]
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
  email?: string | null
  chaveRecuperacao?: string
}

let worker: Worker | null = null
let proximoId = 0
const pendentes = new Map<number, (resposta: Resposta) => void>()

// Armazenamento concreto no main thread (o worker delega-lhe via mensagens).
const storage = criarStorage()

function obterWorker(): Worker {
  if (!worker) {
    worker = new DbWorker()
    worker.onmessage = (evento: MessageEvent<Resposta | PedidoStorage>) => {
      const mensagem = evento.data

      // Pedidos de armazenamento vindos do worker: responde com o resultado.
      if (mensagem.tipo === 'storage-ler' || mensagem.tipo === 'storage-gravar') {
        responderStorage(mensagem)
        return
      }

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

async function responderStorage(mensagem: PedidoStorage) {
  try {
    const bytes =
      mensagem.tipo === 'storage-ler' ? await storage.ler(mensagem.nome) : await storage.gravar(mensagem.nome, mensagem.bytes).then(() => null)
    worker?.postMessage({ tipo: 'storage-resposta', id: mensagem.id, bytes })
  } catch (erro) {
    worker?.postMessage({
      tipo: 'storage-resposta',
      id: mensagem.id,
      bytes: null,
      erro: erro instanceof Error ? erro.message : String(erro),
    })
  }
}

function enviar(mensagem: Record<string, unknown>): Promise<Resposta> {
  const id = ++proximoId
  return new Promise((resolver) => {
    pendentes.set(id, resolver)
    obterWorker().postMessage({ ...mensagem, id })
  })
}

function lancarErro(resposta: Resposta): void {
  if (resposta.erro) throw new Error(resposta.erro)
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
  const resposta = await enviar({ tipo: 'criar', recurso, corpo })
  lancarErro(resposta)
  return resposta.linha!
}

/** Atualiza campos enviados e devolve o registo. */
export async function atualizar(recurso: string, chave: string | number, corpo: Corpo): Promise<Linha> {
  const resposta = await enviar({ tipo: 'atualizar', recurso, chave, corpo })
  lancarErro(resposta)
  return resposta.linha!
}

/** Remove um registo (a BD recusa se houver dependências). */
export async function remover(recurso: string, chave: string | number): Promise<{ ok: boolean }> {
  const resposta = await enviar({ tipo: 'remover', recurso, chave })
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
  const resposta = await enviar({ tipo: 'investir', corpo })
  lancarErro(resposta)
  return { ok: resposta.ok ?? true }
}

/** Resgata (total ou parcialmente) o valor investido de uma conta de investimento. */
export async function resgatar(corpo: Corpo): Promise<ResultadoResgatar> {
  const resposta = await enviar({ tipo: 'resgatar', corpo })
  lancarErro(resposta)
  return { ok: true, resgatado: resposta.resgatado ?? 0, movimento: resposta.movimento! }
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export async function transferencia(corpo: Corpo): Promise<ResultadoTransferencia> {
  const resposta = await enviar({ tipo: 'transferencia', corpo })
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
  const resposta = await enviar({ tipo: 'exec', sql, params })
  lancarErro(resposta)
  return resposta.mudancas ?? 0
}

/** Persiste a base de dados no OPFS (as mutações já persistem automaticamente). */
export async function salvar(): Promise<void> {
  await enviar({ tipo: 'salvar' })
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

// --- Segurança (password / encriptação) --------------------------------------

/** Indica se a BD tem password (está encriptada). */
export async function estado(): Promise<{ encriptada: boolean }> {
  const resposta = await enviar({ tipo: 'estado' })
  lancarErro(resposta)
  return { encriptada: resposta.encriptada ?? false }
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

/** Lê o email de recuperação guardado (ou null). */
export async function obterEmail(): Promise<string | null> {
  const resposta = await enviar({ tipo: 'obter-email' })
  lancarErro(resposta)
  return resposta.email ?? null
}

/** Guarda o email de recuperação. */
export async function definirEmail(email: string): Promise<void> {
  const resposta = await enviar({ tipo: 'definir-email', email })
  lancarErro(resposta)
}
