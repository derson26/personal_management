import DbWorker from './db.worker?worker'
import type { Linha } from './repositorio'
import { bloqueado, executarComBloqueio } from '~/composables/useBloqueioEscrita'
import { obterConexao, notificarDadosAlterados } from './contexto-conexao'
import { importarChaveSync, cifrarTexto, decifrarTexto } from './chave-sync'
import { CHAVE_SYNC_EPOCH, CHAVE_SYNC_VERSAO } from '~/utils/chaves'
import { cabecalhosDispositivo, obterIdDispositivo } from '~/utils/credenciais'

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
  aplicados?: number
  ok?: boolean
  erro?: string
  resgatado?: number
  movimento?: Linha
  origem?: Linha
  destino?: Linha
  gasto?: Linha | null
  id_transferencia?: number
  bytes?: Uint8Array
  contas?: number
  encriptada?: boolean
  bloqueada?: boolean
  chaveRecuperacao?: string
  chaveSync?: string | null
  chavePublica?: string
  cifrado?: string
  historico?: { tipo: string; data: string }[]
  temDados?: boolean
}

type EventoServidor = { id_evento: number; seq: number; payload: string }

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

/** Código de partilha do grupo (chave da sala de sincronização). */
export function obterCodigoPartilha(): string {
  return obterConexao().codigoPartilha
}

/** Código (ID) deste dispositivo. */

function lancarErro(resposta: Resposta): void {
  if (resposta.erro) throw new Error(resposta.erro)
}

/** Bloqueia operações de escrita quando o par está a escrever (bloqueio soft). */
function garantirEscrita(): void {
  if (bloqueado()) {
    throw new Error('O outro dispositivo está a escrever. Aguarda e tenta de novo.')
  }
}

// --- CRUD de alto nível (fonte de dados local via worker) --------------------

/** Lista linhas de um recurso (filtros permitidos pela whitelist do repositório). */
export async function listar(recurso: string, filtros: Filtros = {}): Promise<Linha[]> {
  const resposta = await enviarWorker({ tipo: 'listar', recurso, filtros })
  lancarErro(resposta)
  return resposta.linhas ?? []
}

/** Obtém uma linha por chave. */
export async function obter(recurso: string, chave: string | number): Promise<Linha> {
  const resposta = await enviarWorker({ tipo: 'obter', recurso, chave })
  lancarErro(resposta)
  return resposta.linha!
}

/** Cria e devolve o registo criado. */
export async function criar(recurso: string, corpo: Corpo): Promise<Linha> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'criar', recurso, corpo }))
  lancarErro(resposta)
  return resposta.linha!
}

/** Atualiza campos enviados e devolve o registo. */
export async function atualizar(recurso: string, chave: string | number, corpo: Corpo): Promise<Linha> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() =>
    enviarWorker({ tipo: 'atualizar', recurso, chave, corpo }),
  )
  lancarErro(resposta)
  return resposta.linha!
}

/** Remove um registo (a BD recusa se houver dependências). */
export async function remover(recurso: string, chave: string | number): Promise<{ ok: boolean }> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'remover', recurso, chave }))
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
  id_transferencia?: number
}

/** Investe em ações numa conta de investimento (decrementa saldo, incrementa investido). */
export async function investir(corpo: Corpo): Promise<ResultadoInvestir> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'investir', corpo }))
  lancarErro(resposta)
  return { ok: resposta.ok ?? true }
}

/** Resgata (total ou parcialmente) o valor investido de uma conta de investimento. */
export async function resgatar(corpo: Corpo): Promise<ResultadoResgatar> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'resgatar', corpo }))
  lancarErro(resposta)
  return { ok: true, resgatado: resposta.resgatado ?? 0, movimento: resposta.movimento! }
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export async function transferencia(corpo: Corpo): Promise<ResultadoTransferencia> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'transferencia', corpo }))
  lancarErro(resposta)
  return {
    ok: true,
    origem: resposta.origem!,
    destino: resposta.destino!,
    gasto: resposta.gasto ?? null,
    id_transferencia: resposta.id_transferencia,
  }
}

/** Anula uma transferência por inteiro (desfaz as duas pernas, devolvendo o valor à origem). */
export async function anularTransferencia(idMovimento: number): Promise<void> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() =>
    enviarWorker({ tipo: 'anular-transferencia', idMovimento }),
  )
  lancarErro(resposta)
}

// --- Acesso SQL de baixo nível ----------------------------------------------

/** Executa uma query (SELECT) e devolve as linhas. */
export async function consultar(sql: string, params: unknown[] = []): Promise<Linha[]> {
  const resposta = await enviarWorker({ tipo: 'query', sql, params })
  lancarErro(resposta)
  return resposta.linhas ?? []
}

/** Executa um statement (INSERT/UPDATE/DELETE) e devolve o nº de linhas afetadas. */
export async function executar(sql: string, params: unknown[] = []): Promise<number> {
  garantirEscrita()
  const resposta = await executarComBloqueio(() => enviarWorker({ tipo: 'exec', sql, params }))
  lancarErro(resposta)
  return resposta.mudancas ?? 0
}

/** Persiste a base de dados no OPFS (as mutações já persistem automaticamente). */
export async function salvar(): Promise<void> {
  await enviarWorker({ tipo: 'salvar' })
}

/** Define o offset de IDs deste dispositivo (evita colisões na sincronização P2P). */
export async function definirBase(offset: number): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'definir-base', offset })
  lancarErro(resposta)
}

/** Faz um snapshot (backup) da base de dados atual para o ficheiro de backup. */
export async function fazerBackup(): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'fazer-backup' })
  lancarErro(resposta)
}

/** Devolve o histórico de backups/restauros automáticos. */
export async function listarHistorico(): Promise<{ tipo: string; data: string }[]> {
  const resposta = await enviarWorker({ tipo: 'listar-historico' })
  lancarErro(resposta)
  return resposta.historico ?? []
}

/** Lista eventos de sincronização com ID superior a `depoisDe` (ordem crescente).
 * `proprios` filtra apenas os eventos criados neste dispositivo. */
export async function listarEventos(depoisDe: number, proprios = false): Promise<Linha[]> {
  const resposta = await enviarWorker({ tipo: 'listar-eventos', depoisDe, proprios })
  lancarErro(resposta)
  return resposta.eventos ?? []
}

/** Aplica eventos recebidos de outro dispositivo (fusão local). */
export async function aplicarEventos(eventos: Linha[]): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'aplicar-eventos', eventos })
  lancarErro(resposta)
}

/**
 * Recupera registos apagados reaplicando os eventos `criar`/`atualizar` do
 * histórico (ignorando `remover`) para os recursos indicados. Devolve quantos
 * eventos foram reaplicados.
 */
export async function reconstruirHistorico(recursos: string[]): Promise<number> {
  const resposta = await enviarWorker({ tipo: 'reconstruir-historico', recursos })
  lancarErro(resposta)
  return resposta.aplicados ?? 0
}

// --- Sincronização zero-knowledge -------------------------------------------

/** Devolve a chave de sincronização (hex) ou null se ainda não existir. */
export async function obterChaveSync(): Promise<string | null> {
  const resposta = await enviarWorker({ tipo: 'obter-chave-sync' })
  lancarErro(resposta)
  return resposta.chaveSync ?? null
}

/** Define a chave de sincronização (hex) recebida de outro dispositivo. */
export async function definirChaveSync(chaveSync: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'definir-chave-sync', chaveSync })
  lancarErro(resposta)
}

/** Gera uma chave de sincronização nova (hex) e persiste-a. */
export async function gerarChaveSync(): Promise<string> {
  const resposta = await enviarWorker({ tipo: 'gerar-chave-sync' })
  lancarErro(resposta)
  return resposta.chaveSync ?? ''
}

/** Devolve a chave pública RSA (SPKI, base64) deste dispositivo. */
export async function obterChavePublica(): Promise<string> {
  const resposta = await enviarWorker({ tipo: 'obter-chave-publica' })
  lancarErro(resposta)
  return resposta.chavePublica ?? ''
}

/** Cifra a chave de sincronização com a chave pública do par (base64). */
export async function partilharChaveSync(publicaPar: string): Promise<string> {
  const resposta = await enviarWorker({ tipo: 'partilhar-chave-sync', publicaPar })
  lancarErro(resposta)
  return resposta.cifrado ?? ''
}

/** Decifra e guarda a chave de sincronização partilhada pelo par. */
export async function importarChaveSyncPartilhada(cifrado: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'importar-chave-sync-partilhada', cifrado })
  lancarErro(resposta)
}

/** Eventos próprios enviados por pedido (igual ao limite do servidor). */
const LOTE_PUSH = 200

/**
 * Sincroniza este dispositivo com o grupo: envia os eventos locais (cifrados) e
 * aplica os eventos recebidos. O servidor só guarda os payloads cifrados.
 *
 * Usa dois cursores (persistidos por grupo): `push` (maior `id_evento` próprio
 * já enviado) e `pull` (maior `seq` já aplicado). Assim, cada ciclo só re-envia
 * os eventos próprios novos e só descarrega/decifra os eventos novos do par.
 * Idempotente: o servidor faz dedup por `id_evento` e a fusão local também.
 */
export async function sincronizar(): Promise<void> {
  const codigo = obterCodigoPartilha()
  if (!codigo) return
  const id = obterIdDispositivo()
  if (!id) return
  const chaveSync = await obterChaveSync()
  if (!chaveSync) {
    // Emparelhado mas sem chave de sincronização: sem ela é impossível
    // decifrar os eventos do grupo. Sinaliza em vez de falhar em silêncio.
    throw new Error('Chave de sincronização em falta. Importa-a na página Conexão.')
  }

  const chave = await importarChaveSync(chaveSync)

  // Envia e recebe em lotes (o servidor limita o tamanho de cada pedido e de
  // cada resposta). Termina quando não há mais eventos próprios por enviar nem
  // eventos do grupo por receber. O limite de rondas evita ciclos infinitos.
  for (let ronda = 0; ronda < 10_000; ronda += 1) {
    const cursores = lerCursores(codigo)

    // Push: cifra apenas os eventos próprios ainda não enviados (um lote).
    const locais = (await listarEventos(cursores.push, true)).slice(0, LOTE_PUSH)
    const eventos = await Promise.all(
      locais.map(async (evento) => ({
        id_evento: Number(evento.id_evento),
        payload: await cifrarTexto(chave, JSON.stringify(evento)),
      })),
    )

    const resposta = await $fetch<{
      eventos: EventoServidor[]
      versao: number
      epoch?: string
      mais?: boolean
    }>('/api/sync', {
      method: 'POST',
      headers: cabecalhosDispositivo(),
      body: { sala: codigo, desde: cursores.pull, eventos },
    })

    // O servidor reiniciou (perdeu o log de eventos, ex.: deploy sem disco
    // persistente) ou este dispositivo ainda não conhecia o epoch: repõe os
    // cursores para reenviar todo o histórico próprio e re-descarregar tudo.
    // Idempotente (dedup por id_evento no servidor e local). Cobre também o
    // estado atual (dispositivos com cursores altos e servidor vazio).
    const epochGuardado = lerEpoch()
    if (resposta.epoch && resposta.epoch !== epochGuardado) {
      gravarEpoch(resposta.epoch)
      gravarCursores(codigo, { push: 0, pull: 0 })
      continue
    }
    gravarEpoch(resposta.epoch)

    // Pull: desencripta e aplica os eventos novos (dedup por id_evento).
    const claros: Linha[] = []
    for (const remoto of resposta.eventos ?? []) {
      claros.push(JSON.parse(await decifrarTexto(chave, remoto.payload)) as Linha)
    }
    if (claros.length) {
      await aplicarEventos(claros)
      notificarDadosAlterados()
    }

    const maxPush = locais.length ? Math.max(...locais.map((e) => Number(e.id_evento))) : cursores.push
    gravarCursores(codigo, { push: maxPush, pull: resposta.versao ?? cursores.pull })

    if (locais.length < LOTE_PUSH && !resposta.mais) break
  }
}

/** Epoch do servidor (identifica o "tempo de vida" do log de eventos). */
function lerEpoch(): string {
  if (typeof localStorage === 'undefined') return ''
  return localStorage.getItem(CHAVE_SYNC_EPOCH) ?? ''
}

function gravarEpoch(epoch: string | undefined): void {
  if (typeof localStorage === 'undefined' || !epoch) return
  localStorage.setItem(CHAVE_SYNC_EPOCH, epoch)
}

/** Cursores de sincronização (push por id_evento, pull por seq) por grupo. */
type CursoresSync = { push: number; pull: number }

function lerCursores(codigo: string): CursoresSync {
  if (typeof localStorage === 'undefined') return { push: 0, pull: 0 }
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_SYNC_VERSAO) ?? '{}') as Record<
      string,
      CursoresSync
    >
    const c = dados[codigo]
    return { push: Number(c?.push) || 0, pull: Number(c?.pull) || 0 }
  } catch {
    return { push: 0, pull: 0 }
  }
}

function gravarCursores(codigo: string, cursores: CursoresSync): void {
  if (typeof localStorage === 'undefined') return
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_SYNC_VERSAO) ?? '{}') as Record<
      string,
      CursoresSync
    >
    dados[codigo] = cursores
    localStorage.setItem(CHAVE_SYNC_VERSAO, JSON.stringify(dados))
  } catch {
    // silencioso
  }
}

// --- Backup / reset ----------------------------------------------------------

/** Devolve o conteúdo atual da BD (cópia SQLite) para descarregar como backup. */
export async function exportar(): Promise<Uint8Array> {
  const resposta = await enviarWorker({ tipo: 'exportar' })
  lancarErro(resposta)
  return resposta.bytes!
}

/** Substitui a BD atual pelo conteúdo de um ficheiro de backup (valida antes). */
export async function restaurar(bytes: Uint8Array): Promise<{ ok: boolean; contas: number }> {
  const resposta = await enviarWorker({ tipo: 'restaurar', bytes })
  lancarErro(resposta)
  return { ok: resposta.ok ?? true, contas: resposta.contas ?? 0 }
}

/** Apaga todos os dados e cria uma BD nova e vazia (aplica o schema base). */
export async function apagar(): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'apagar' })
  lancarErro(resposta)
}

/** Apaga tudo exceto as contas bancárias; se `zerar`, remove também saldo/extrato. */
export async function apagarMantendoContas(zerar: boolean): Promise<void> {
  garantirEscrita()
  const resposta = await enviarWorker({ tipo: 'apagar-mantendo-contas', zerar })
  lancarErro(resposta)
}

// --- Segurança (password / encriptação) --------------------------------------

/** Indica se a BD tem password (está encriptada) e se está bloqueada (por desbloquear). */
export async function estado(): Promise<{ encriptada: boolean; bloqueada: boolean }> {
  const resposta = await enviarWorker({ tipo: 'estado' })
  lancarErro(resposta)
  return {
    encriptada: resposta.encriptada ?? false,
    bloqueada: resposta.bloqueada ?? false,
  }
}

/** Desbloqueia a BD com o PIN (deriva a chave e desencripta). */
export async function desbloquear(password: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'desbloquear', password })
  lancarErro(resposta)
}

/** Recupera a BD com a chave de recuperação (sem o PIN). Depois usa definirPinNovo. */
export async function recuperar(chaveRecuperacao: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'recuperar', chaveRecuperacao })
  lancarErro(resposta)
}

/** Define o PIN (quando ainda não existe), encripta a BD e devolve a chave de recuperação. */
export async function definirPassword(password: string): Promise<{ chaveRecuperacao: string }> {
  const resposta = await enviarWorker({ tipo: 'definir-password', password })
  lancarErro(resposta)
  return { chaveRecuperacao: resposta.chaveRecuperacao ?? '' }
}

/** Altera o PIN (re-embrulha a chave-mestre). A chave de recuperação mantém-se. */
export async function alterarPassword(passwordAtual: string, passwordNova: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'alterar-password', passwordAtual, passwordNova })
  lancarErro(resposta)
}

/** Define um PIN novo após a recuperação (sem exigir o PIN antigo). */
export async function definirPinNovo(password: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'definir-pin-novo', password })
  lancarErro(resposta)
}

/** Remove o PIN (a BD volta a ficar sem encriptação). */
export async function removerPassword(passwordAtual: string): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'remover-password', passwordAtual })
  lancarErro(resposta)
}

/** Bloqueia a BD (limpa a chave da memória); o próximo acesso exige desbloquear. */
export async function bloquear(): Promise<void> {
  const resposta = await enviarWorker({ tipo: 'bloquear' })
  lancarErro(resposta)
}
