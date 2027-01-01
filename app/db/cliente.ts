/**
 * Camada de dados do browser.
 *
 * - **Leituras** (listar, obter, consultas): na fotografia do espaço guardada
 *   no browser (worker + OPFS). Funcionam também sem internet.
 * - **Escritas**: vão ao servidor (`/api/espacos/:id/operacao`), que aplica as
 *   regras e devolve a nova versão; a seguir o browser descarrega a fotografia
 *   atualizada. Sem internet a app fica em modo só-leitura.
 *
 * O espaço atual é definido pelo plugin `conta.client.ts` (`definirEspaco`).
 */
import DbWorker from './db.worker?worker'
import type { Linha } from './repositorio'

export type Filtros = Record<string, unknown>
export type Corpo = Record<string, unknown>
export type { Linha }

export const ERRO_SEM_INTERNET = 'Sem internet — modo só-leitura. A escrita está desativada.'

type Resposta = {
  tipo: 'resultado'
  id: number
  erro?: string
  linhas?: Linha[]
  linha?: Linha
  bytes?: Uint8Array
  versao?: number
  existe?: boolean
  encriptado?: boolean
  ok?: boolean
}

let worker: Worker | null = null
let proximoId = 0
const pendentes = new Map<number, (resposta: Resposta) => void>()

function obterWorker(): Worker {
  if (!worker) {
    worker = new DbWorker()
    worker.onmessage = (evento: MessageEvent<Resposta>) => {
      const resolver = pendentes.get(evento.data.id)
      if (resolver) {
        pendentes.delete(evento.data.id)
        resolver(evento.data)
      }
    }
  }
  return worker
}

async function enviarWorker(mensagem: Record<string, unknown>, transferir: Transferable[] = []): Promise<Resposta> {
  const id = ++proximoId
  const resposta = await new Promise<Resposta>((resolver) => {
    pendentes.set(id, resolver)
    obterWorker().postMessage({ ...mensagem, id }, { transfer: transferir })
  })
  if (resposta.erro) throw new Error(resposta.erro)
  return resposta
}

// --- Espaço atual e notificação de alterações ------------------------------

let espacoAtual: number | null = null
let versaoLocal = -1
const ouvintes = new Set<() => void>()

/** Regista uma função chamada sempre que a fotografia muda (as páginas re-leem). */
export function aoMudarDados(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => ouvintes.delete(fn)
}

function notificar(): void {
  for (const fn of ouvintes) fn()
}

export function obterEspacoAtual(): number | null {
  return espacoAtual
}

/** Versão da fotografia local do espaço atual (-1 se não houver). */
export function obterVersaoLocal(): number {
  return versaoLocal
}

/**
 * Muda para o espaço indicado: abre logo a fotografia guardada (se houver) e,
 * com internet, descarrega a versão mais recente.
 */
export async function definirEspaco(idEspaco: number | null): Promise<void> {
  espacoAtual = idEspaco
  versaoLocal = -1
  if (idEspaco == null) return
  const resposta = await enviarWorker({ tipo: 'abrir', chave: String(idEspaco) })
  versaoLocal = resposta.existe ? (resposta.versao ?? -1) : -1
  if (resposta.existe) notificar()
}

/** Fração descarregada (0–1) da fotografia; chamada durante o download. */
export type AoProgresso = (fracao: number) => void

/**
 * Descarrega a fotografia do espaço. Com `aoProgresso`, lê o corpo aos
 * bocados e informa a fração recebida (pelo `content-length`).
 */
async function descarregarFotografia(
  id: number,
  aoProgresso?: AoProgresso,
): Promise<{ bytes: Uint8Array; versao: number | null }> {
  const resposta = await fetch(`/api/espacos/${id}/snapshot`, { credentials: 'same-origin', cache: 'no-store' })
  if (!resposta.ok) {
    throw Object.assign(new Error(`HTTP ${resposta.status}`), { statusCode: resposta.status, status: resposta.status })
  }
  const cabecalhoVersao = resposta.headers.get('x-versao')
  const versao = cabecalhoVersao == null ? null : Number(cabecalhoVersao)
  const total = Number(resposta.headers.get('content-length')) || 0
  if (!aoProgresso || !resposta.body || !total) {
    const bytes = new Uint8Array(await resposta.arrayBuffer())
    aoProgresso?.(1)
    return { bytes, versao }
  }
  const leitor = resposta.body.getReader()
  const partes: Uint8Array[] = []
  let recebidos = 0
  for (;;) {
    const { done, value } = await leitor.read()
    if (done) break
    partes.push(value)
    recebidos += value.byteLength
    aoProgresso(Math.min(1, recebidos / total))
  }
  const bytes = new Uint8Array(recebidos)
  let posicao = 0
  for (const parte of partes) {
    bytes.set(parte, posicao)
    posicao += parte.byteLength
  }
  aoProgresso(1)
  return { bytes, versao }
}

/**
 * Atualiza a fotografia se o servidor tiver uma versão mais recente (ou se
 * `versaoConhecida` for maior do que a local). Devolve true se mudou.
 * `aoProgresso` recebe a fração descarregada (para o indicador de progresso).
 */
export async function atualizarFotografia(versaoConhecida?: number, aoProgresso?: AoProgresso): Promise<boolean> {
  const id = espacoAtual
  if (id == null) return false
  let versao = versaoConhecida
  if (versao === undefined) {
    versao = (await $fetch<{ versao: number }>(`/api/espacos/${id}/versao`)).versao
  }
  if (versao === versaoLocal) {
    aoProgresso?.(1)
    return false
  }
  const recebida = await descarregarFotografia(id, aoProgresso)
  if (espacoAtual !== id) return false // mudou de espaço entretanto
  const bytes = recebida.bytes
  const versaoRecebida = recebida.versao ?? versao
  // Uma fotografia pedida antes de outra mais recente (ex.: a do arranque e a
  // de uma escrita) não pode substituí-la: as versões só aumentam.
  if (versaoLocal >= 0 && versaoRecebida < versaoLocal) return false
  await enviarWorker({ tipo: 'carregar', chave: String(id), bytes, versao: versaoRecebida }, [bytes.buffer])
  versaoLocal = versaoRecebida
  notificar()
  return true
}

/** Apaga as fotografias guardadas neste dispositivo (terminar sessão). */
export async function esquecerDados(): Promise<void> {
  espacoAtual = null
  versaoLocal = -1
  await enviarWorker({ tipo: 'esquecer' })
  notificar()
}

// --- Leituras (fotografia local) -------------------------------------------

/** Lista linhas de um recurso (filtros permitidos pela whitelist do repositório). */
export async function listar(recurso: string, filtros: Filtros = {}): Promise<Linha[]> {
  if (espacoAtual == null || versaoLocal < 0) return []
  return (await enviarWorker({ tipo: 'listar', recurso, filtros })).linhas ?? []
}

/** Obtém uma linha por chave. */
export async function obter(recurso: string, chave: string | number): Promise<Linha> {
  return (await enviarWorker({ tipo: 'obter', recurso, chave })).linha!
}

/** Consulta só de leitura (SELECT) sobre a fotografia local. */
export async function consultar(sql: string, params: unknown[] = []): Promise<Linha[]> {
  if (espacoAtual == null || versaoLocal < 0) return []
  return (await enviarWorker({ tipo: 'query', sql, params })).linhas ?? []
}

// --- Escritas (servidor) ---------------------------------------------------

/**
 * Erro da API com a mensagem para o utilizador (vem em `data.mensagem`, com os
 * acentos intactos) e o código HTTP em `statusCode`.
 */
/** Resposta 5xx sem mensagem (ex.: o servidor foi abaixo e o alojamento respondeu 502). */
export const ERRO_SERVIDOR = 'O servidor não conseguiu concluir o pedido. Tenta de novo dentro de momentos.'

export function erroDaApi(erro: unknown): Error {
  const e = erro as {
    data?: { data?: { mensagem?: string }; statusMessage?: string }
    statusCode?: number
    status?: number
  }
  // `||`: o h3 em produção manda `statusMessage: ''` nos erros 500.
  const mensagem = e?.data?.data?.mensagem || e?.data?.statusMessage
  if (!mensagem) {
    const estado = e?.statusCode ?? e?.status ?? 0
    if (estado >= 500) return Object.assign(new Error(ERRO_SERVIDOR, { cause: erro }), { statusCode: estado })
    return erro instanceof Error ? erro : new Error(String(erro))
  }
  return Object.assign(new Error(mensagem, { cause: erro }), { statusCode: e.statusCode })
}

function ehErroDeRede(erro: unknown): boolean {
  const e = erro as { statusCode?: number; status?: number; response?: unknown; name?: string }
  return !e?.response && !e?.statusCode && !e?.status && e?.name === 'FetchError'
}

/** Envia uma escrita ao servidor e atualiza a fotografia. */
async function escrever<T>(operacao: Record<string, unknown>): Promise<T> {
  const id = espacoAtual
  if (id == null) throw new Error('Nenhum espaço selecionado.')
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error(ERRO_SEM_INTERNET)
  let resposta: { resultado: T; versao: number }
  try {
    resposta = await $fetch<{ resultado: T; versao: number }>(`/api/espacos/${id}/operacao`, {
      method: 'POST',
      body: operacao,
    })
  } catch (erro) {
    if (ehErroDeRede(erro)) throw new Error(ERRO_SEM_INTERNET, { cause: erro })
    throw erroDaApi(erro)
  }
  await atualizarFotografia(resposta.versao).catch(() => {})
  return resposta.resultado
}

/** Cria e devolve o registo criado. */
export async function criar(recurso: string, corpo: Corpo, extra: OpcoesEscrita = {}): Promise<Linha> {
  return (await escrever<{ linha: Linha }>({ tipo: 'criar', recurso, corpo, ...extra })).linha
}

/**
 * Opções de criar/atualizar: `reforcoAdicional` (gastos) reforça a falta da categoria,
 * em cêntimos; `lembrete` (criar gastos/rendimentos) adiciona-o também aos lembretes;
 * `pagamento` (atualizar um lembrete) marca-o «Pago»/«Recebido» e regista o gasto ou o
 * rendimento nessa conta.
 */
export type OpcoesEscrita = { reforcoAdicional?: number; lembrete?: boolean; pagamento?: { id_conta: number; data?: string } }

/** Atualiza campos enviados e devolve o registo. */
export async function atualizar(
  recurso: string,
  chave: string | number,
  corpo: Corpo,
  extra: OpcoesEscrita = {},
): Promise<Linha> {
  return (await escrever<{ linha: Linha }>({ tipo: 'atualizar', recurso, chave, corpo, ...extra })).linha
}

/** Remove um registo (a BD recusa se houver dependências). */
export async function remover(recurso: string, chave: string | number): Promise<{ ok: boolean }> {
  await escrever({ tipo: 'remover', recurso, chave })
  return { ok: true }
}

/** Adiciona um gasto ou rendimento já registado aos lembretes (fica ligado a ele). */
export async function adicionarLembrete(recurso: 'gastos' | 'rendimentos', chave: number): Promise<void> {
  await escrever({ tipo: 'adicionar-lembrete', recurso, chave })
}

export type ResultadoInvestir = { ok: boolean }
export type ResultadoResgatar = { ok: boolean; resgatado: number; movimento: Linha }
export type ResultadoTransferencia = {
  ok: boolean
  origem: Linha
  destino: Linha
  gasto: Linha | null
  id_transferencia?: number
}

/** Investe numa conta de investimento (decrementa saldo, incrementa investido). */
export async function investir(corpo: Corpo): Promise<ResultadoInvestir> {
  await escrever({ tipo: 'investir', corpo })
  return { ok: true }
}

/** Resgata (total ou parcialmente) o valor investido de uma conta de investimento. */
export async function resgatar(corpo: Corpo): Promise<ResultadoResgatar> {
  const r = await escrever<{ resgatado?: number; movimento: Linha }>({ tipo: 'resgatar', corpo })
  return { ok: true, resgatado: r.resgatado ?? 0, movimento: r.movimento }
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export async function transferencia(corpo: Corpo): Promise<ResultadoTransferencia> {
  const r = await escrever<{ origem: Linha; destino: Linha; gasto?: Linha | null; id_transferencia?: number }>({
    tipo: 'transferencia',
    corpo,
  })
  return { ok: true, origem: r.origem, destino: r.destino, gasto: r.gasto ?? null, id_transferencia: r.id_transferencia }
}

/** Passa uma transferência pendente a «Efetuado» (`corpo` pode alterar os seus dados). */
export async function efetuarTransferencia(idPendente: number, corpo: Corpo = {}): Promise<void> {
  await escrever({ tipo: 'efetuar-transferencia', idPendente, corpo })
}

/** Levantamento de uma conta à Ordem (valor + taxa opcional, debitados da conta). */
export async function levantamento(corpo: Corpo): Promise<{ ok: boolean }> {
  await escrever({ tipo: 'levantamento', corpo })
  return { ok: true }
}

/** Transfere ações (posições) de uma conta de investimento para outra. */
export async function transferirAcoes(corpo: Corpo): Promise<{ ok: boolean; transferidas: number }> {
  const r = await escrever<{ transferidas?: number }>({ tipo: 'transferir-acoes', corpo })
  return { ok: true, transferidas: r.transferidas ?? 0 }
}

/** Anula uma transferência por inteiro (desfaz as duas pernas). */
export async function anularTransferencia(idMovimento: number): Promise<void> {
  await escrever({ tipo: 'anular-transferencia', idMovimento })
}

/** Apaga todos os dados do espaço (só o dono). */
export async function apagar(): Promise<void> {
  await escrever({ tipo: 'apagar' })
}

/** Apaga tudo exceto as contas bancárias; se `zerar`, remove também saldo/extrato (só o dono). */
export async function apagarMantendoContas(zerar: boolean): Promise<void> {
  await escrever({ tipo: 'apagar-mantendo-contas', zerar })
}

// --- Backup ----------------------------------------------------------------

/** Cópia da base do espaço (a fotografia atual) para descarregar como backup. */
export async function exportar(): Promise<Uint8Array> {
  return (await enviarWorker({ tipo: 'exportar' })).bytes!
}

/** Substitui os dados do espaço por um ficheiro de backup (o servidor valida; só o dono). */
export async function restaurar(bytes: Uint8Array): Promise<{ ok: boolean; contas: number }> {
  const id = espacoAtual
  if (id == null) throw new Error('Nenhum espaço selecionado.')
  if (!navigator.onLine) throw new Error(ERRO_SEM_INTERNET)
  const r = await $fetch<{ versao: number; contas: number }>(`/api/espacos/${id}/importar`, {
    method: 'POST',
    body: bytes,
    headers: { 'content-type': 'application/vnd.sqlite3' },
  }).catch((erro) => {
    throw erroDaApi(erro)
  })
  await atualizarFotografia(r.versao)
  return { ok: true, contas: r.contas }
}

export type BackupServidor = { id: number; versao: number; criado_em: string; bytes: number }

export async function listarBackups(): Promise<BackupServidor[]> {
  if (espacoAtual == null) return []
  return $fetch<BackupServidor[]>(`/api/espacos/${espacoAtual}/backups`)
}

export async function restaurarBackup(idBackup: number): Promise<{ contas: number }> {
  const id = espacoAtual
  if (id == null) throw new Error('Nenhum espaço selecionado.')
  const r = await $fetch<{ versao: number; contas: number }>(`/api/espacos/${id}/backups/restaurar`, {
    method: 'POST',
    body: { id: idBackup },
  }).catch((erro) => {
    throw erroDaApi(erro)
  })
  await atualizarFotografia(r.versao)
  return { contas: r.contas }
}

// --- Dados antigos deste dispositivo (antes das contas) ----------------------

/** Há uma base antiga neste browser (dados que viviam só aqui)? */
export async function verificarDadosAntigos(): Promise<{ existe: boolean; encriptado: boolean }> {
  const r = await enviarWorker({ tipo: 'legado' })
  return { existe: !!r.existe, encriptado: !!r.encriptado }
}

/**
 * Envia a base antiga para o espaço atual (com o PIN antigo, se estava
 * protegida) e arquiva-a neste dispositivo.
 */
export async function importarDadosAntigos(pin?: string): Promise<{ contas: number }> {
  const { bytes } = await enviarWorker({ tipo: 'ler-legado', pin })
  const r = await restaurar(bytes!)
  await enviarWorker({ tipo: 'arquivar-legado' })
  return { contas: r.contas }
}

/** Deixa de oferecer a importação (mantém uma cópia arquivada neste dispositivo). */
export async function ignorarDadosAntigos(): Promise<void> {
  await enviarWorker({ tipo: 'arquivar-legado' })
}
