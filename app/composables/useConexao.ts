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
 * com o MESMO id (provando-o com o seu token secreto) e pede para voltar a
 * ligar-se aos pares guardados no browser — o servidor só refaz a ligação
 * quando o par também o pede. Isto só é feito quando o dispositivo também foi
 * perdido — um desemparelhamento deliberado não apaga o registo do
 * dispositivo, por isso nunca é confundido com um deploy.
 *
 * Segurança: todos os pedidos levam `x-pm-id` + `x-pm-token`; emparelhar
 * exige um código de convite gerado pelo outro dispositivo; e a chave pública
 * de cada par fica fixada no primeiro contacto — se mudar, a chave de
 * sincronização deixa de lhe ser enviada automaticamente.
 */

import {
  CHAVE_CODIGO_PARTILHA,
  CHAVE_DISPOSITIVO,
  CHAVE_DISPOSITIVO_CHAVES_FIXADAS,
  CHAVE_DISPOSITIVO_NOME,
  CHAVE_DISPOSITIVO_PARES,
} from '~/utils/chaves'
import { cabecalhosDispositivo, obterTokenDispositivo } from '~/utils/credenciais'

export type DispositivoConexao = {
  id: string
  nome: string
  criado_em: string
  /** Última vez que o dispositivo foi visto online (heartbeat de presença). */
  visto_em?: string
  browser?: string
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

// --- Fixação das chaves públicas dos pares (TOFU) ---------------------------

function lerChavesFixadas(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const cru = localStorage.getItem(CHAVE_DISPOSITIVO_CHAVES_FIXADAS)
    const obj = cru ? (JSON.parse(cru) as unknown) : {}
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? (obj as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function gravarChavesFixadas(chaves: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(CHAVE_DISPOSITIVO_CHAVES_FIXADAS, JSON.stringify(chaves))
}

/** Esquece a chave fixada de um par (desemparelhamento ou novo emparelhamento consentido). */
export function esquecerChaveFixada(id: string): void {
  const chaves = lerChavesFixadas()
  if (!(id in chaves)) return
  delete chaves[id]
  gravarChavesFixadas(chaves)
}

export type EstadoChavePar = 'sem-chave' | 'confiavel' | 'alterada'

/**
 * Compara a chave pública atual do par com a fixada no primeiro contacto.
 * Na primeira vez fixa-a (`confiavel`); se mudar depois, devolve `alterada` —
 * pode ser o servidor (ou alguém) a trocar a chave para receber a chave de
 * sincronização. Nesse caso não se partilha nada automaticamente.
 */
export function verificarChavePar(par: DispositivoConexao): EstadoChavePar {
  if (!par.chave_publica) return 'sem-chave'
  const chaves = lerChavesFixadas()
  const fixada = chaves[par.id]
  if (!fixada) {
    chaves[par.id] = par.chave_publica
    gravarChavesFixadas(chaves)
    return 'confiavel'
  }
  return fixada === par.chave_publica ? 'confiavel' : 'alterada'
}

/** Aceita explicitamente a nova chave de um par (depois de comparar a impressão digital). */
export function confiarNovaChave(par: DispositivoConexao): void {
  if (!par.chave_publica) return
  gravarChavesFixadas({ ...lerChavesFixadas(), [par.id]: par.chave_publica })
}

/** Une as duas listas por `id`; a do servidor vence (dados mais frescos). */
export function mesclarPares(locais: DispositivoConexao[], servidor: DispositivoConexao[]): DispositivoConexao[] {
  const porId = new Map<string, DispositivoConexao>()
  for (const p of locais) porId.set(p.id, p)
  for (const p of servidor) porId.set(p.id, p)
  return [...porId.values()]
}

/** POST autenticado com as credenciais deste dispositivo. */
function postar<T>(url: string, body: Record<string, unknown> = {}): Promise<T> {
  return $fetch(url, { method: 'POST', body, headers: cabecalhosDispositivo() }) as Promise<T>
}

export async function obterEstado(): Promise<EstadoConexao> {
  return $fetch<EstadoConexao>('/api/conexao/estado', { headers: cabecalhosDispositivo() })
}

/** Atualiza o nome legível deste dispositivo no servidor e no browser. */
export async function guardarNome(nome: string): Promise<void> {
  await postar('/api/conexao/nome', { nome })
  guardarNomeLocal(nome)
}

/** Envia um heartbeat de presença ao servidor (marca este dispositivo como online). */
export async function marcarPresenca(): Promise<void> {
  await postar('/api/conexao/presenca')
}

/** Regista a chave pública RSA deste dispositivo (para os pares partilharem a chave). */
export async function registarChavePublica(chavePublica: string): Promise<void> {
  await postar('/api/conexao/chave-publica', { chavePublica })
}

/** Envia a chave de sincronização cifrada com a chave pública de `para` (relay). */
export async function enviarChaveCifrada(para: string, chave: string): Promise<void> {
  await postar('/api/conexao/chave-sync', { para, chave })
}

/** Gera um código de convite (uso único, válido 10 minutos) para outro dispositivo entrar no grupo. */
export async function gerarConvite(): Promise<{ codigo: string; expira_em: string }> {
  return postar('/api/conexao/convite')
}

/** Entra no grupo de outro dispositivo com o código de convite que ele gerou. */
export async function emparelharCom(convite: string): Promise<DispositivoConexao> {
  const resposta = await postar<{ par: DispositivoConexao }>('/api/conexao/emparelhar', { convite })
  // Emparelhamento novo e consentido: fixa a chave atual do anfitrião (esquece
  // uma eventual chave antiga de um emparelhamento anterior).
  esquecerChaveFixada(resposta.par.id)
  verificarChavePar(resposta.par)
  // Guarda logo localmente para o emparelhamento persistir mesmo que a
  // re-leitura seguinte falhe (rede).
  adicionarParLocal(resposta.par)
  return resposta.par
}

/** Remove o emparelhamento com o dispositivo indicado (deixa de partilhar dados). */
export async function desemparelharDe(codigo: string): Promise<void> {
  await postar('/api/conexao/desemparelhar', { codigo })
  removerParLocal(codigo)
  esquecerChaveFixada(codigo)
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
 * Pede ao servidor para re-estabelecer os emparelhamentos guardados no browser.
 * É usado APENAS quando o dispositivo também foi perdido (deploy) — assim um
 * desemparelhamento deliberado (que não apaga o registo do dispositivo) nunca
 * é revertido. O servidor só refaz cada ligação quando o par também a pedir
 * (o outro lado pede-a quando voltar a abrir a app).
 */
async function restabelecerEmparelhamentos(id: string): Promise<void> {
  const pares = obterParesLocal()
    .map((p) => p.id)
    .filter((p) => p !== id)
  if (!pares.length) return
  try {
    await postar('/api/conexao/restabelecer', { pares })
  } catch {
    // Sem rede: tenta de novo na próxima verificação.
  }
}

/** Regista este dispositivo (novo, ou com o MESMO id após o servidor o perder). */
function registar(nome: string, id?: string): Promise<DispositivoConexao> {
  return $fetch<DispositivoConexao>('/api/conexao/registar', {
    method: 'POST',
    body: { nome, token: obterTokenDispositivo(), ...(id ? { id } : {}) },
  })
}

function estadoHttp(erro: unknown): number | undefined {
  const e = erro as { statusCode?: number; status?: number; response?: { status?: number } }
  return e?.statusCode ?? e?.status ?? e?.response?.status
}

/** Novo registo do zero (o ID antigo deixou de ser nosso): esquece pares e chaves fixadas. */
async function novaIdentidade(nome: string): Promise<ResultadoConexao> {
  localStorage.removeItem(CHAVE_ID)
  guardarParesLocal([])
  gravarChavesFixadas({})
  const dispositivo = await registar(obterNomeLocal() || nome)
  guardarIdLocal(dispositivo.id)
  definirCodigoPartilha(dispositivo.id)
  return { dispositivo, pares: [], codigo: dispositivo.id }
}

/**
 * Lê o estado do servidor. Um 401 com ID local significa que o servidor ainda
 * não conhece o nosso token (dispositivo anterior aos tokens): regista-o com o
 * mesmo id para o associar. Se o servidor recusar (403: o id tem outro dono),
 * devolve `null` para o chamador criar uma identidade nova.
 */
async function obterEstadoAutenticado(idLocal: string, nome: string): Promise<EstadoConexao | null> {
  try {
    return await obterEstado()
  } catch (erro) {
    if (estadoHttp(erro) !== 401) throw erro
    try {
      await registar(obterNomeLocal() || nome, idLocal)
    } catch (erroRegisto) {
      if (estadoHttp(erroRegisto) === 403) return null
      throw erroRegisto
    }
    return obterEstado()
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
      const dispositivo = await registar(obterNomeLocal() || nome)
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
    const estado = await obterEstadoAutenticado(idLocal, nome)
    if (!estado) return await novaIdentidade(nome)

    if (estado.dispositivo) {
      // O servidor ainda tem o dispositivo: confia na lista de pares do servidor
      // (um par em falta aqui é um desemparelhamento deliberado, não um deploy).
      persistirPares(estado.pares ?? [])
      definirCodigoPartilha(estado.codigo)
      return { dispositivo: estado.dispositivo, pares: estado.pares ?? [], codigo: estado.codigo }
    }

    // O servidor perdeu o registo (deploy): re-regista com o MESMO id e
    // re-estabelece os pares guardados no browser.
    const dispositivo = await registar(obterNomeLocal() || nome, idLocal)
    guardarIdLocal(dispositivo.id)
    guardarNomeLocal(dispositivo.nome)

    await restabelecerEmparelhamentos(dispositivo.id)
    const atualizado = await obterEstado()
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
