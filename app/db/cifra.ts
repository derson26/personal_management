/**
 * Cifra whole-file para a base de dados local.
 *
 * Formato do ficheiro encriptado:
 *   versão (1 byte) | salt (16 bytes) | nonce (12 bytes) | ciphertext+tag
 *
 * A chave AES-GCM (256 bits) é derivada da password via PBKDF2 (Web Crypto),
 * com um salt aleatório por password. A password nunca é guardada: para
 * desbloquear, deriva-se a chave e tenta-se desencriptar; se a tag GCM validar,
 * a password está correta.
 */

export const VERSAO_ENCRIPTADA = 1
const SALT_BYTES = 16
const NONCE_BYTES = 12
const CABECALHO = 1 + SALT_BYTES + NONCE_BYTES // 29
// Iterações mais altas para compensar o espaço pequeno de um PIN de 6 algarismos
// (10^6 combinações): torna o brute-force significativamente mais lento.
const ITERACOES_PBKDF2 = 310_000

function codificarPassword(password: string): Uint8Array {
  return new TextEncoder().encode(password)
}

/** True se o blob começa com a marca de encriptação (tem password). */
export function estaEncriptado(blob: Uint8Array): boolean {
  return blob.length > CABECALHO && blob[0] === VERSAO_ENCRIPTADA
}

/** Extrai o salt do cabeçalho do ficheiro encriptado. */
export function extrairSalt(blob: Uint8Array): Uint8Array {
  return blob.slice(1, 1 + SALT_BYTES)
}

/** Deriva a chave AES-GCM a partir da password e do salt (PBKDF2-SHA256). */
export async function derivarChave(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    codificarPassword(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERACOES_PBKDF2, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    true, // extractable: necessário para comparar chaves ao alterar a password
    ['encrypt', 'decrypt'],
  )
}

/** Encripta bytes e devolve o blob `versão | salt | nonce | ciphertext`. */
export async function encriptar(
  bytes: Uint8Array,
  chave: CryptoKey,
  salt: Uint8Array,
): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chave, bytes),
  )

  const blob = new Uint8Array(CABECALHO + cifrado.length)
  blob[0] = VERSAO_ENCRIPTADA
  blob.set(salt, 1)
  blob.set(nonce, 1 + SALT_BYTES)
  blob.set(cifrado, CABECALHO)
  return blob
}

/** Desencripta o blob; lança `Password incorreta.` se a tag GCM não validar. */
export async function desencriptar(blob: Uint8Array, chave: CryptoKey): Promise<Uint8Array> {
  const nonce = blob.slice(1 + SALT_BYTES, CABECALHO)
  const cifrado = blob.slice(CABECALHO)
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, chave, cifrado))
  } catch {
    throw new Error('Password incorreta.')
  }
}

/** Compara duas chaves AES-GCM pelos bytes crus. */
export async function chavesIguais(a: CryptoKey, b: CryptoKey): Promise<boolean> {
  const rawa = new Uint8Array(await crypto.subtle.exportKey('raw', a))
  const rawb = new Uint8Array(await crypto.subtle.exportKey('raw', b))
  return rawa.length === rawb.length && rawa.every((valor, indice) => valor === rawb[indice])
}

/** Gera um salt aleatório novo. */
export function gerarSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES))
}

/** Valida que o PIN tem exatamente 6 algarismos. */
export function ehPinValido(pin: string): boolean {
  return /^\d{6}$/.test(pin)
}
