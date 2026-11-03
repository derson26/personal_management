/**
 * Sessão persistente (desbloqueio sem reintroduzir o PIN após um reload).
 *
 * A chave-mestre (MK) é **embrulhada** com uma chave de sessão (PUK, gerada
 * uma vez e guardada como CryptoKey não-extraível no IndexedDB) via Web Crypto
 * (AES-GCM). Só o resultado embrulhado (ciphertext) é gravado — nunca a MK em
 * claro. Ao recarregar, o worker desembrulha a MK com a PUK e desencripta a BD
 * sem pedir o PIN.
 *
 * Política de segurança: os dados lidos do IndexedDB são tratados como **não
 * confiáveis** — valida-se a versão, o tipo e o tamanho dos campos e a tag GCM
 * (que falha se a chave/ficheiro tiver sido adulterado). Em caso de erro,
 * descarta-se a sessão e volta a exigir o PIN.
 *
 * Limitação conhecida (trade-off aceite): a PUK e a MK embrulhada vivem no
 * mesmo origin (IndexedDB), por isso um script injetado por XSS conseguiria
 * desembrulhar a MK. Para esse cenário, a única proteção é exigir o PIN em cada
 * acesso (o comportamento anterior). "Bloquear" (menu/inatividade) apaga a MK
 * embrulhada e volta a exigir o PIN.
 */

import { paraBuffer } from './bytes'

const NOME_BD = 'pm-sessao'
const NOME_STORE = 'chaves'
const CHAVE_PUK = 'puk'
const CHAVE_MK = 'mk'

const VERSAO = 1
const NONCE_BYTES = 12

function abrirBD(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(NOME_BD, 1)
    pedido.onupgradeneeded = () => {
      const db = pedido.result
      if (!db.objectStoreNames.contains(NOME_STORE)) db.createObjectStore(NOME_STORE)
    }
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rejeitar(pedido.error ?? new Error('IndexedDB indisponível.'))
  })
}

function ler<T>(chave: string): Promise<T | undefined> {
  return abrirBD().then(
    (db) =>
      new Promise((resolver, rejeitar) => {
        const tx = db.transaction(NOME_STORE, 'readonly')
        const pedido = tx.objectStore(NOME_STORE).get(chave)
        pedido.onsuccess = () => resolver(pedido.result as T | undefined)
        pedido.onerror = () => rejeitar(pedido.error)
      }),
  )
}

function gravar(chave: string, valor: unknown): Promise<void> {
  return abrirBD().then(
    (db) =>
      new Promise((resolver, rejeitar) => {
        const tx = db.transaction(NOME_STORE, 'readwrite')
        tx.objectStore(NOME_STORE).put(valor, chave)
        tx.oncomplete = () => resolver()
        tx.onerror = () => rejeitar(tx.error)
      }),
  )
}

function apagar(chave: string): Promise<void> {
  return abrirBD().then(
    (db) =>
      new Promise((resolver, rejeitar) => {
        const tx = db.transaction(NOME_STORE, 'readwrite')
        tx.objectStore(NOME_STORE).delete(chave)
        tx.oncomplete = () => resolver()
        tx.onerror = () => rejeitar(tx.error)
      }),
  )
}

/** Devolve a PUK (gerando-a na primeira utilização, não-extraível). */
async function obterPuk(): Promise<CryptoKey> {
  const existente = await ler<CryptoKey>(CHAVE_PUK)
  if (existente) return existente
  const nova = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // não-extraível: só serve para embrulhar/desembrulhar a MK
    ['wrapKey', 'unwrapKey'],
  )
  await gravar(CHAVE_PUK, nova)
  return nova
}

/** Embrulha a chave-mestre com a PUK e guarda o resultado no IndexedDB. */
export async function guardarMk(mk: CryptoKey): Promise<void> {
  const puk = await obterPuk()
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const wrapped = new Uint8Array(
    await crypto.subtle.wrapKey('raw', mk, puk, { name: 'AES-GCM', iv: nonce }),
  )
  await gravar(CHAVE_MK, { versao: VERSAO, nonce, wrapped })
}

/** Lê e desembrulha a MK persistida; devolve null se não existir ou for inválida. */
export async function obterMk(): Promise<CryptoKey | null> {
  try {
    const puk = await ler<CryptoKey>(CHAVE_PUK)
    if (!puk) return null

    const dados = await ler<{ versao?: unknown; nonce?: unknown; wrapped?: unknown }>(CHAVE_MK)
    if (!dados || dados.versao !== VERSAO) return null
    if (!(dados.nonce instanceof Uint8Array) || !(dados.wrapped instanceof Uint8Array)) return null
    if (dados.nonce.length !== NONCE_BYTES || dados.wrapped.length === 0) return null

    return await crypto.subtle.unwrapKey(
      'raw',
      paraBuffer(dados.wrapped),
      puk,
      { name: 'AES-GCM', iv: paraBuffer(dados.nonce) },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt'],
    )
  } catch {
    // Dados adulterados ou chave inválida: trata como "sem sessão".
    return null
  }
}

/** Apaga a MK embrulhada (bloqueio manual/inatividade/reset). */
export async function limparMk(): Promise<void> {
  try {
    await apagar(CHAVE_MK)
  } catch {
    // silencioso: a ausência da sessão já obriga a pedir o PIN
  }
}
