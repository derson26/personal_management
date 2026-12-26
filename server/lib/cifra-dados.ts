/**
 * Encriptação em repouso dos dados dos espaços (`espacos.dados` e
 * `espacos_backups.dados`) com **AES-256-GCM**.
 *
 * A chave vem da variável de ambiente `PM_CHAVE_DADOS` (32 bytes: 64 caracteres
 * hex ou base64) e **nunca** é guardada na base de dados: quem tiver acesso só
 * ao Postgres (ex.: o Neon) vê bytes cifrados. Para trocar de chave, a antiga
 * passa para `PM_CHAVES_DADOS_ANTERIORES` (separadas por vírgulas) e, ao
 * arrancar, o servidor volta a cifrar tudo com a nova (`cifrarDadosPendentes`).
 *
 * Formato: `PMC1` (4 bytes) + impressão da chave (4 bytes, SHA-256) + IV (12) +
 * tag GCM (16) + dados cifrados. O id do espaço entra como AAD: um bloco cifrado
 * de um espaço não abre noutro.
 *
 * Sem chave (desenvolvimento) grava em claro; dados em claro (ainda não
 * cifrados) continuam a ler-se, para a transição ser gradual.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { ErroHttp } from './erros'

const MAGICO = Buffer.from('PMC1')
const TAM_IMPRESSAO = 4
const TAM_IV = 12
const TAM_TAG = 16
const CABECALHO = MAGICO.length + TAM_IMPRESSAO + TAM_IV + TAM_TAG

type Chave = { bytes: Buffer; impressao: Buffer }

/** Lê uma chave (64 hex ou base64 de 32 bytes). */
export function lerChave(texto: string): Chave {
  const t = texto.trim()
  const bytes = /^[0-9a-fA-F]{64}$/.test(t) ? Buffer.from(t, 'hex') : Buffer.from(t, 'base64')
  if (bytes.length !== 32) {
    throw new Error('PM_CHAVE_DADOS tem de ter 32 bytes (64 caracteres hex, ex.: `openssl rand -hex 32`).')
  }
  return { bytes, impressao: createHash('sha256').update(bytes).digest().subarray(0, TAM_IMPRESSAO) }
}

let cache: { origem: string; atual: Chave | null; todas: Chave[] } | null = null

/** Chave atual e anteriores (lidas do ambiente; refeitas se o ambiente mudar, ex.: testes). */
function chaves(): { atual: Chave | null; todas: Chave[] } {
  const atualTxt = process.env.PM_CHAVE_DADOS ?? ''
  const anterioresTxt = process.env.PM_CHAVES_DADOS_ANTERIORES ?? ''
  const origem = `${atualTxt}|${anterioresTxt}`
  if (cache?.origem !== origem) {
    const atual = atualTxt.trim() ? lerChave(atualTxt) : null
    const anteriores = anterioresTxt.split(',').map((x) => x.trim()).filter(Boolean).map(lerChave)
    cache = { origem, atual, todas: [...(atual ? [atual] : []), ...anteriores] }
  }
  return cache
}

/** Há chave configurada? */
export const temChaveDados = (): boolean => !!chaves().atual

/** Impressão da chave atual (para encontrar os dados ainda por cifrar com ela). */
export const impressaoAtual = (): Buffer | null => chaves().atual?.impressao ?? null

export const estaCifrado = (dados: Uint8Array): boolean =>
  dados.length >= CABECALHO && Buffer.from(dados.subarray(0, MAGICO.length)).equals(MAGICO)

/** A que pertencem os bytes: um espaço (o id) ou outro contexto (ex.: `contextoMensagem`). */
export type ContextoCifra = number | string
/** Contexto do texto de uma mensagem: não abre noutra conversa nem com outro autor. */
export const contextoMensagem = (remetente: number, destinatario: number): string =>
  `mensagem:${remetente}:${destinatario}`
/** Contexto do som de uma mensagem de voz (partilhado pelas cópias de um envio a várias pessoas). */
export const contextoAudio = (id: string): string => `audio:${id}`
/** Contexto de um valor de `config_servidor`. */
export const contextoConfig = (chave: string): string => `config:${chave}`

const aad = (contexto: ContextoCifra) =>
  Buffer.from(typeof contexto === 'number' ? `espaco:${contexto}` : contexto)

/** Cifra os bytes (de um espaço ou de uma mensagem) com a chave atual (em claro, se não houver chave). */
export function cifrarDados(dados: Uint8Array, contexto: ContextoCifra): Uint8Array {
  const chave = chaves().atual
  if (!chave) return dados
  const iv = randomBytes(TAM_IV)
  const cifra = createCipheriv('aes-256-gcm', chave.bytes, iv)
  cifra.setAAD(aad(contexto))
  const corpo = Buffer.concat([cifra.update(dados), cifra.final()])
  return new Uint8Array(Buffer.concat([MAGICO, chave.impressao, iv, cifra.getAuthTag(), corpo]))
}

/** Decifra (ou devolve tal como estão os dados ainda em claro). */
export function decifrarDados(dados: Uint8Array, contexto: ContextoCifra): Uint8Array {
  if (!estaCifrado(dados)) return dados
  const b = Buffer.from(dados)
  let p = MAGICO.length
  const impressao = b.subarray(p, (p += TAM_IMPRESSAO))
  const iv = b.subarray(p, (p += TAM_IV))
  const tag = b.subarray(p, (p += TAM_TAG))
  const chave = chaves().todas.find((c) => c.impressao.equals(impressao))
  if (!chave) {
    throw new ErroHttp(500, 'Os dados estão encriptados e falta a chave (PM_CHAVE_DADOS) no servidor.')
  }
  try {
    const decifra = createDecipheriv('aes-256-gcm', chave.bytes, iv)
    decifra.setAAD(aad(contexto))
    decifra.setAuthTag(tag)
    return new Uint8Array(Buffer.concat([decifra.update(b.subarray(p)), decifra.final()]))
  } catch {
    throw new ErroHttp(500, 'Não foi possível desencriptar os dados do espaço.')
  }
}
