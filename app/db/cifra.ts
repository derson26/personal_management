/**
 * Cifra whole-file para a base de dados local.
 *
 * Formato do ficheiro encriptado (versões 2 e 3, mesmo layout):
 *   versão(1) | salt_pin(16) | nonce_pin(12) | wrapped_pin(48)
 *   | salt_rk(16) | nonce_rk(12) | wrapped_rk(48) | nonce_db(12) | ciphertext_db
 *
 * - `wrapped_pin` = AES-GCM(chave-mestre MK, chave derivada do PIN);
 * - `wrapped_rk`  = AES-GCM(MK, chave derivada da chave de recuperação);
 * - `ciphertext_db` = AES-GCM(dados da BD, MK).
 *
 * A MK é a chave real. O PIN e a chave de recuperação servem só para a
 * desembrulhar. Assim, esquecer o PIN não perde os dados: a chave de
 * recuperação desembrulha a MK. Nem o PIN nem a chave de recuperação são
 * guardados em claro — a MK fica guardada embrulhada com ambos.
 *
 * Derivação da chave do PIN:
 * - **v3** (atual): Argon2id (64 MiB, 3 iterações). Um PIN de 6 algarismos só
 *   tem 1 milhão de combinações; com PBKDF2 uma GPU testava-as todas em
 *   minutos se alguém copiasse o ficheiro. O Argon2id exige 64 MiB de memória
 *   por tentativa, o que torna esse ataque muito mais caro.
 * - **v2** (antiga): PBKDF2-SHA256 (310 000 iterações). Continua a abrir e é
 *   migrada para v3 no primeiro desbloqueio com o PIN.
 * A chave de recuperação (128 bits aleatórios) usa PBKDF2 nas duas versões: a
 * sua entropia já a protege.
 */
import { argon2id } from 'hash-wasm'
import { paraBuffer } from './bytes'

export const VERSAO_ENCRIPTADA = 3
/** Versão antiga (PIN com PBKDF2), ainda suportada para leitura e migração. */
export const VERSAO_PBKDF2 = 2

/** Parâmetros do Argon2id para o PIN (v3). */
const ARGON2 = { memoriaKiB: 64 * 1024, iteracoes: 3, paralelismo: 1 }
const SALT_BYTES = 16
const NONCE_BYTES = 12
const WRAPPED_BYTES = 48 // 32 (chave AES-256) + 16 (tag GCM)
const ITERACOES_PBKDF2 = 310_000

// Offsets no cabeçalho.
const OFF_SALT_PIN = 1
const OFF_NONCE_PIN = OFF_SALT_PIN + SALT_BYTES
const OFF_WRAPPED_PIN = OFF_NONCE_PIN + NONCE_BYTES
const OFF_SALT_RK = OFF_WRAPPED_PIN + WRAPPED_BYTES
const OFF_NONCE_RK = OFF_SALT_RK + SALT_BYTES
const OFF_WRAPPED_RK = OFF_NONCE_RK + NONCE_BYTES
const OFF_NONCE_DB = OFF_WRAPPED_RK + WRAPPED_BYTES
const CABECALHO = OFF_NONCE_DB + NONCE_BYTES

const ALGORITMO_AES_GCM = { name: 'AES-GCM' } as const

function codificar(texto: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(texto)
}

function gerarNonce(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
}

/** True se o blob começa com a marca de encriptação (tem PIN). */
export function estaEncriptado(blob: Uint8Array): boolean {
  return blob.length > CABECALHO && (blob[0] === VERSAO_ENCRIPTADA || blob[0] === VERSAO_PBKDF2)
}

/** True se o ficheiro usa a derivação antiga do PIN e deve ser migrado. */
export function precisaMigrar(blob: Uint8Array): boolean {
  return estaEncriptado(blob) && blob[0] === VERSAO_PBKDF2
}

/** Deriva a chave de embrulho do PIN com Argon2id (v3). */
export async function derivarChaveArgon2(segredo: string, salt: Uint8Array): Promise<CryptoKey> {
  const bruto = await argon2id({
    password: segredo,
    salt,
    parallelism: ARGON2.paralelismo,
    iterations: ARGON2.iteracoes,
    memorySize: ARGON2.memoriaKiB,
    hashLength: 32,
    outputType: 'binary',
  })
  return crypto.subtle.importKey('raw', bruto as BufferSource, { name: 'AES-GCM', length: 256 }, false, [
    'wrapKey',
    'unwrapKey',
  ])
}

/** Chave de embrulho do PIN conforme a versão do ficheiro. */
function derivarChavePin(pin: string, salt: Uint8Array, versao: number): Promise<CryptoKey> {
  return versao === VERSAO_PBKDF2 ? derivarChave(pin, salt) : derivarChaveArgon2(pin, salt)
}

/** Extrai o salt do PIN do cabeçalho. */
export function extrairSalt(blob: Uint8Array): Uint8Array {
  return blob.slice(OFF_SALT_PIN, OFF_SALT_PIN + SALT_BYTES)
}

/** Deriva uma chave AES-GCM (para embrulhar/desembrulhar a chave-mestre). */
export async function derivarChave(segredo: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', codificar(segredo), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: paraBuffer(salt), iterations: ITERACOES_PBKDF2, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    true, // extractable: necessário para comparar e embrulhar chaves
    ['wrapKey', 'unwrapKey'],
  )
}

/** Gera um salt aleatório. */
export function gerarSalt(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES))
}

/** Gera uma chave-mestre AES-GCM aleatória (extractable, para embrulhar). */
export function gerarChaveMestre(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}

/** Gera uma chave de recuperação aleatória (hex, 128 bits). */
export function gerarChaveRecuperacao(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Valida que o PIN tem exatamente 6 algarismos. */
export function ehPinValido(pin: string): boolean {
  return /^\d{6}$/.test(pin)
}

/** Compara duas chaves AES-GCM pelos bytes crus. */
export async function chavesIguais(a: CryptoKey, b: CryptoKey): Promise<boolean> {
  const rawa = new Uint8Array(await crypto.subtle.exportKey('raw', a))
  const rawb = new Uint8Array(await crypto.subtle.exportKey('raw', b))
  return rawa.length === rawb.length && rawa.every((valor, indice) => valor === rawb[indice])
}

/** Encripta a BD com um PIN novo e gera a chave de recuperação. */
export async function encriptarComPin(
  dbBytes: Uint8Array,
  pin: string,
): Promise<{ blob: Uint8Array; chaveRecuperacao: string; mk: CryptoKey }> {
  const mk = await gerarChaveMestre()
  const chaveRecuperacao = gerarChaveRecuperacao()

  const saltPin = gerarSalt()
  const saltRk = gerarSalt()
  const keyPin = await derivarChaveArgon2(pin, saltPin)
  const keyRk = await derivarChave(chaveRecuperacao, saltRk)

  const noncePin = gerarNonce()
  const wrappedPin = new Uint8Array(
    await crypto.subtle.wrapKey('raw', mk, keyPin, { ...ALGORITMO_AES_GCM, iv: noncePin }),
  )

  const nonceRk = gerarNonce()
  const wrappedRk = new Uint8Array(
    await crypto.subtle.wrapKey('raw', mk, keyRk, { ...ALGORITMO_AES_GCM, iv: nonceRk }),
  )

  const nonceDb = gerarNonce()
  const ciphertextDb = new Uint8Array(
    await crypto.subtle.encrypt({ ...ALGORITMO_AES_GCM, iv: nonceDb }, mk, paraBuffer(dbBytes)),
  )

  const blob = new Uint8Array(CABECALHO + ciphertextDb.length)
  blob[0] = VERSAO_ENCRIPTADA
  blob.set(saltPin, OFF_SALT_PIN)
  blob.set(noncePin, OFF_NONCE_PIN)
  blob.set(wrappedPin, OFF_WRAPPED_PIN)
  blob.set(saltRk, OFF_SALT_RK)
  blob.set(nonceRk, OFF_NONCE_RK)
  blob.set(wrappedRk, OFF_WRAPPED_RK)
  blob.set(nonceDb, OFF_NONCE_DB)
  blob.set(ciphertextDb, CABECALHO)

  return { blob, chaveRecuperacao, mk }
}

/** Re-encripta a BD com a MK, mantendo o cabeçalho (chaves embrulhadas). */
export async function encriptarComChave(
  blob: Uint8Array,
  mk: CryptoKey,
  dbBytes: Uint8Array,
): Promise<Uint8Array> {
  const nonceDb = gerarNonce()
  const ciphertextDb = new Uint8Array(
    await crypto.subtle.encrypt({ ...ALGORITMO_AES_GCM, iv: nonceDb }, mk, paraBuffer(dbBytes)),
  )

  const novo = new Uint8Array(CABECALHO + ciphertextDb.length)
  novo.set(blob.subarray(0, CABECALHO), 0)
  novo.set(nonceDb, OFF_NONCE_DB)
  novo.set(ciphertextDb, CABECALHO)
  return novo
}

/** Verifica se o PIN corresponde à MK guardada (sem desencriptar a BD). */
export async function verificarPin(blob: Uint8Array, pin: string, mk: CryptoKey): Promise<boolean> {
  const saltPin = extrairSalt(blob)
  const keyPin = await derivarChavePin(pin, saltPin, blob[0]!)
  const noncePin = blob.slice(OFF_NONCE_PIN, OFF_NONCE_PIN + NONCE_BYTES)
  const wrappedPin = blob.slice(OFF_WRAPPED_PIN, OFF_WRAPPED_PIN + WRAPPED_BYTES)
  try {
    const mk2 = await crypto.subtle.unwrapKey(
      'raw',
      wrappedPin,
      keyPin,
      { ...ALGORITMO_AES_GCM, iv: noncePin },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt'],
    )
    return chavesIguais(mk, mk2)
  } catch {
    return false
  }
}

/** Desembrulha a MK com uma chave de embrulho e desencripta a BD. */
async function desencriptarComChave(
  blob: Uint8Array,
  keyWrapper: CryptoKey,
  offNonce: number,
  offWrapped: number,
): Promise<{ dbBytes: Uint8Array; mk: CryptoKey }> {
  const nonce = blob.slice(offNonce, offNonce + NONCE_BYTES)
  const wrapped = blob.slice(offWrapped, offWrapped + WRAPPED_BYTES)

  let mk: CryptoKey
  try {
    mk = await crypto.subtle.unwrapKey(
      'raw',
      wrapped,
      keyWrapper,
      { ...ALGORITMO_AES_GCM, iv: nonce },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt'],
    )
  } catch {
    throw new Error('Chave inválida.')
  }

  const nonceDb = blob.slice(OFF_NONCE_DB, OFF_NONCE_DB + NONCE_BYTES)
  const ciphertextDb = blob.slice(CABECALHO)
  const dbBytes = new Uint8Array(
    await crypto.subtle.decrypt({ ...ALGORITMO_AES_GCM, iv: nonceDb }, mk, ciphertextDb),
  )
  return { dbBytes, mk }
}

/** Desencripta a BD com o PIN (desbloqueio normal). Lança "PIN incorreto." se falhar. */
export async function desencriptarComPin(
  blob: Uint8Array,
  pin: string,
): Promise<{ dbBytes: Uint8Array; mk: CryptoKey }> {
  const saltPin = extrairSalt(blob)
  const keyPin = await derivarChavePin(pin, saltPin, blob[0]!)
  try {
    return await desencriptarComChave(blob, keyPin, OFF_NONCE_PIN, OFF_WRAPPED_PIN)
  } catch {
    throw new Error('PIN incorreto.')
  }
}

/** Desencripta a BD com a chave mestre. Lança "Chave mestre inválida." se falhar. */
export async function desencriptarComRecuperacao(
  blob: Uint8Array,
  chaveRecuperacao: string,
): Promise<{ dbBytes: Uint8Array; mk: CryptoKey }> {
  const saltRk = blob.slice(OFF_SALT_RK, OFF_SALT_RK + SALT_BYTES)
  const keyRk = await derivarChave(chaveRecuperacao, saltRk)
  try {
    return await desencriptarComChave(blob, keyRk, OFF_NONCE_RK, OFF_WRAPPED_RK)
  } catch {
    throw new Error('Chave mestre inválida.')
  }
}

/** Desencripta a BD com a chave-mestre já desembrulhada (sessão persistente). */
export async function desencriptarComMk(blob: Uint8Array, mk: CryptoKey): Promise<Uint8Array> {
  const nonceDb = blob.slice(OFF_NONCE_DB, OFF_NONCE_DB + NONCE_BYTES)
  const ciphertextDb = blob.slice(CABECALHO)
  return new Uint8Array(
    await crypto.subtle.decrypt({ ...ALGORITMO_AES_GCM, iv: nonceDb }, mk, ciphertextDb),
  )
}

/**
 * Re-embrulha a MK com um PIN novo, mantendo a BD e a chave de recuperação.
 * Escreve sempre no formato atual (v3, Argon2id) — é também a migração de v2.
 */
export async function reaplicarPin(
  blob: Uint8Array,
  mk: CryptoKey,
  pinNovo: string,
): Promise<Uint8Array> {
  const saltPin = gerarSalt()
  const keyPin = await derivarChaveArgon2(pinNovo, saltPin)
  const noncePin = gerarNonce()
  const wrappedPin = new Uint8Array(
    await crypto.subtle.wrapKey('raw', mk, keyPin, { ...ALGORITMO_AES_GCM, iv: noncePin }),
  )

  const novo = new Uint8Array(blob)
  novo[0] = VERSAO_ENCRIPTADA
  novo.set(saltPin, OFF_SALT_PIN)
  novo.set(noncePin, OFF_NONCE_PIN)
  novo.set(wrappedPin, OFF_WRAPPED_PIN)
  return novo
}
