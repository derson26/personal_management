/**
 * Identidade/emparelhamento de dispositivos para sincronização.
 *
 * O código (ID) do dispositivo, o nome e a lista de pares ficam guardados no
 * `localStorage` (a identidade do próprio dispositivo + com quem está
 * emparelhado). O servidor também guarda a identidade e os emparelhamentos
 * (Postgres quando `DATABASE_URL` está definida, senão ficheiro JSON).
 *
 * O objectivo é o código e os emparelhamentos **não se perderem com um
 * deploy**: se o servidor perder o registo do dispositivo, este re-regista-se
 * com o MESMO id (idempotente) e re-estabelece os pares guardados no browser.
 * Isto só é feito quando o dispositivo também foi perdido — um desemparelhamento
 * deliberado não apaga o registo do dispositivo, por isso nunca é confundido
 * com um deploy.
 */

import {
  CHAVE_CODIGO_PARTILHA,
  CHAVE_DISPOSITIVO,
  CHAVE_DISPOSITIVO_NOME,
  CHAVE_DISPOSITIVO_PARES,
} from '~/utils/chaves'

export type DispositivoConexao = {
  id: string
  nome: string
  criado_em: string
  /** Última vez que o dispositivo foi visto online (heartbeat de presença). */
  visto_em?: string
  browser?: string
  ip?: string
  pais?: string
  /** Chave pública RSA (SPKI, base64) para partilha automática da chave de sincronização. */
  chave_publica?: string
  /** Chave de sincronização cifrada com a chave pública deste dispositivo (relay). */
  chave_sync_cifrada?: string
}

export type EstadoConexao = {
  dispositivo: DispositivoConexao | null
  pares: DispositivoConexao[]
  /** Código de partilha do grupo (chave da BD central). */
  codigo: string
}

export type ResultadoConexao = {
  dispositivo: DispositivoConexao | null
  pares: DispositivoConexao[]
  codigo: string
}

const CHAVE_ID = CHAVE_DISPOSITIVO
const CHAVE_NOME = CHAVE_DISPOSITIVO_NOME
const CHAVE_PARES = CHAVE_DISPOSITIVO_PARES

/** Janela (ms) em que um dispositivo é considerado online desde o último heartbeat. */
export const LIMIAR_PRESENCA_MS = 15_000

/** Verdadeiro se o dispositivo fez heartbeat há pouco tempo (está online). */
export function estaOnline(par: DispositivoConexao): boolean {
  if (!par.visto_em) return false
  const visto = Date.parse(par.visto_em)
  return Number.isFinite(visto) && Date.now() - visto <= LIMIAR_PRESENCA_MS
}

function obterIdLocal(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(CHAVE_ID)
}

function guardarIdLocal(id: string): void {
  localStorage.setItem(CHAVE_ID, id)
}

function obterNomeLocal(): string {
  if (typeof localStorage === 'undefined') return ''
  return localStorage.getItem(CHAVE_NOME) ?? ''
}

function guardarNomeLocal(nome: string): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(CHAVE_NOME, nome)
}

function obterParesLocal(): DispositivoConexao[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const cru = localStorage.getItem(CHAVE_PARES)
    const arr = cru ? (JSON.parse(cru) as unknown) : []
    if (!Array.isArray(arr)) return []
    // Suporta o formato antigo (array de IDs) e o novo (array de objetos).
    return arr
      .map((x) => (typeof x === 'string' ? { id: x, nome: '', criado_em: '' } : x))
      .filter((x): x is DispositivoConexao => !!x && typeof x.id === 'string')
  } catch {
    return []
  }
}

function guardarParesLocal(pares: DispositivoConexao[]): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(CHAVE_PARES, JSON.stringify(pares))
}

/** Acrescenta (ou atualiza) um par na lista local, sem duplicar. */
function adicionarParLocal(par: DispositivoConexao): void {
  guardarParesLocal([...obterParesLocal().filter((p) => p.id !== par.id), par])
}

/** Remove um par da lista local (desemparelhamento). */
function removerParLocal(id: string): void {
  guardarParesLocal(obterParesLocal().filter((p) => p.id !== id))
}

/** Une as duas listas por `id`; a do servidor vence (dados mais frescos). */
export function mesclarPares(locais: DispositivoConexao[], servidor: DispositivoConexao[]): DispositivoConexao[] {
  const porId = new Map<string, DispositivoConexao>()
  for (const p of locais) porId.set(p.id, p)
  for (const p of servidor) porId.set(p.id, p)
  return [...porId.values()]
}

export async function obterEstado(id: string): Promise<EstadoConexao> {
  return $fetch<EstadoConexao>('/api/conexao/estado', { query: { id } })
}

/** Atualiza o nome legível deste dispositivo no servidor e no browser. */
export async function guardarNome(id: string, nome: string): Promise<void> {
  await $fetch('/api/conexao/nome', { method: 'POST', body: { id, nome } })
  guardarNomeLocal(nome)
}

/** Envia um heartbeat de presença ao servidor (marca este dispositivo como online). */
export async function marcarPresenca(id: string): Promise<void> {
  await $fetch('/api/conexao/presenca', { method: 'POST', body: { id } })
}

/** Regista a chave pública RSA deste dispositivo (para os pares partilharem a chave). */
export async function registarChavePublica(id: string, chavePublica: string): Promise<void> {
  await $fetch('/api/conexao/chave-publica', { method: 'POST', body: { id, chavePublica } })
}

/** Envia a chave de sincronização cifrada com a chave pública de `para` (relay). */
export async function enviarChaveCifrada(de: string, para: string, chave: string): Promise<void> {
  await $fetch('/api/conexao/chave-sync', { method: 'POST', body: { de, para, chave } })
}

/** Emparelha este dispositivo (`id`) com o dispositivo do código indicado. */
export async function emparelharCom(id: string, codigo: string): Promise<DispositivoConexao> {
  const resposta = await $fetch<{ par: DispositivoConexao }>('/api/conexao/emparelhar', {
    method: 'POST',
    body: { id, codigo },
  })
  // Guarda logo localmente para o emparelhamento persistir mesmo que a
  // re-leitura seguinte falhe (rede).
  adicionarParLocal(resposta.par)
  return resposta.par
}

/** Remove o emparelhamento com o dispositivo indicado (deixa de partilhar dados). */
export async function desemparelharDe(id: string, codigo: string): Promise<void> {
  await $fetch('/api/conexao/desemparelhar', { method: 'POST', body: { id, codigo } })
  removerParLocal(codigo)
}

/** Guarda no browser a lista de pares (fonte de verdade para re-emparelhar). */
export function persistirPares(pares: DispositivoConexao[]): void {
  guardarParesLocal(pares)
}

/** Guarda no estado partilhado o código de partilha do grupo (chave da BD central). */
function definirCodigoPartilha(codigo: string): void {
  useState<string>(CHAVE_CODIGO_PARTILHA, () => '').value = codigo
}

/**
 * Re-estabelece no servidor os emparelhamentos guardados no browser. É usado
 * APENAS quando o dispositivo também foi perdido (deploy) — assim um
 * desemparelhamento deliberado (que não apaga o registo do dispositivo) nunca
 * é revertido. Tolerante: se um par ainda não se registou, ignora e o
 * re-emparelhamento acontece quando o outro lado voltar a abrir a app.
 */
async function restabelecerEmparelhamentos(id: string): Promise<void> {
  for (const par of obterParesLocal()) {
    if (par.id === id) continue
    try {
      await emparelharCom(id, par.id)
    } catch {
      // O par pode ainda não estar registado — o outro lado re-emparelha ao abrir.
    }
  }
}

/**
 * Regista (ou recupera) este dispositivo e devolve o estado completo
 * (dispositivo + pares), preservando o código e os emparelhamentos através de
 * deploys.
 *
 * - Sem código guardado: regista um dispositivo novo (a página Conexão trata
 *   do nome).
 * - O servidor ainda tem o dispositivo: confia na lista de pares do servidor
 *   (um par em falta aqui é um desemparelhamento deliberado, não um deploy).
 * - O servidor perdeu o dispositivo (deploy): re-regista com o MESMO id e
 *   re-estabelece os pares guardados no browser.
 */
export async function obterOuRegistarConexao(nome: string): Promise<ResultadoConexao> {
  const idLocal = obterIdLocal()

  if (!idLocal) {
    try {
      const dispositivo = await $fetch<DispositivoConexao>('/api/conexao/registar', {
        method: 'POST',
        body: { nome: obterNomeLocal() || nome },
      })
      guardarIdLocal(dispositivo.id)
      guardarNomeLocal(dispositivo.nome)
      definirCodigoPartilha(dispositivo.id)
      return { dispositivo, pares: [], codigo: dispositivo.id }
    } catch {
      // Sem rede e ainda sem código: não há estado para mostrar.
      return { dispositivo: null, pares: [], codigo: '' }
    }
  }

  try {
    const estado = await obterEstado(idLocal)

    if (estado.dispositivo) {
      // O servidor ainda tem o dispositivo: confia na lista de pares do servidor
      // (um par em falta aqui é um desemparelhamento deliberado, não um deploy).
      persistirPares(estado.pares ?? [])
      definirCodigoPartilha(estado.codigo)
      return { dispositivo: estado.dispositivo, pares: estado.pares ?? [], codigo: estado.codigo }
    }

    // O servidor perdeu o registo (deploy): re-regista com o MESMO id e
    // re-estabelece os pares guardados no browser.
    const dispositivo = await $fetch<DispositivoConexao>('/api/conexao/registar', {
      method: 'POST',
      body: { nome: obterNomeLocal() || nome, id: idLocal },
    })
    guardarIdLocal(dispositivo.id)
    guardarNomeLocal(dispositivo.nome)

    await restabelecerEmparelhamentos(dispositivo.id)
    const atualizado = await obterEstado(dispositivo.id)
    // Mantém os pares locais ainda não re-estabelecidos (o par pode não ter
    // re-aberto a app desde o deploy) em vez de os perder.
    const pares = mesclarPares(obterParesLocal(), atualizado.pares ?? [])
    persistirPares(pares)
    definirCodigoPartilha(atualizado.codigo)
    return {
      dispositivo: atualizado.dispositivo ?? dispositivo,
      pares,
      codigo: atualizado.codigo,
    }
  } catch {
    // Sem rede: devolve o estado em cache (pares marcados offline) em vez de
    // mostrar a lista vazia — o emparelhamento mantém-se persistente.
    const pares = obterParesLocal()
    definirCodigoPartilha(idLocal)
    return {
      dispositivo: { id: idLocal, nome: obterNomeLocal() || 'Dispositivo', criado_em: '' },
      pares,
      codigo: idLocal,
    }
  }
}
