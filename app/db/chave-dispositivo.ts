/**
 * Par de chaves RSA-OAEP do dispositivo, para partilhar a **chave de
 * sincronização** automaticamente durante o emparelhamento (zero-knowledge).
 *
 * Cada dispositivo tem um par RSA (público/privado). A chave pública é registada
 * no servidor (junto com o dispositivo). Quando um dispositivo **com** chave de
 * sincronização emparelha com outro, cifra a chave de sincronização com a chave
 * pública do par e envia o resultado pelo servidor (que nunca a lê). O par
 * decifra com a sua chave privada e fica a ter a chave de sincronização, sem
 * transferência manual.
 */

const ALGORITMO_RSA: RsaHashedKeyGenParams = {
  name: 'RSA-OAEP',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
}

function bytesParaBase64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i += 1) binario += String.fromCharCode(bytes[i]!)
  return btoa(binario)
}

function base64ParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binario = atob(base64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i)
  return bytes
}

function hexParaBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16)
  return bytes
}

function bytesParaHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Gera um par de chaves RSA-OAEP (extractable, para persistir a privada). */
export function gerarParChaves(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ALGORITMO_RSA, true, ['encrypt', 'decrypt'])
}

/** Exporta a chave pública (SPKI, base64). */
export async function exportarChavePublica(publica: CryptoKey): Promise<string> {
  return bytesParaBase64(new Uint8Array(await crypto.subtle.exportKey('spki', publica)))
}

/** Exporta a chave privada (PKCS8, base64). */
export async function exportarChavePrivada(privada: CryptoKey): Promise<string> {
  return bytesParaBase64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', privada)))
}

/** Importa a chave pública do par (SPKI, base64) — só para cifrar. */
export function importarChavePublica(base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', base64ParaBytes(base64), ALGORITMO_RSA, true, ['encrypt'])
}

/** Importa a chave privada local (PKCS8, base64). */
export function importarChavePrivada(base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', base64ParaBytes(base64), ALGORITMO_RSA, true, ['decrypt'])
}

/** Cifra a chave de sincronização (hex) com a chave pública do par. */
export async function cifrarChaveSync(hex: string, publicaPar: CryptoKey): Promise<string> {
  const cifrado = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicaPar, hexParaBytes(hex))
  return bytesParaBase64(new Uint8Array(cifrado))
}

/** Decifra a chave de sincronização com a chave privada local. */
export async function decifrarChaveSync(base64: string, privada: CryptoKey): Promise<string> {
  const bytes = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privada, base64ParaBytes(base64))
  return bytesParaHex(new Uint8Array(bytes))
}

/**
 * Impressão digital de uma chave pública (SPKI, base64): os primeiros 16 bytes
 * do SHA-256 em hex, em grupos de 4 (ex.: "a1b2 c3d4 …"). Serve para o
 * utilizador comparar, nos dois ecrãs, que a chave do par não foi trocada.
 */
export async function impressaoDigital(base64: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', base64ParaBytes(base64)))
  const hex = bytesParaHex(hash.slice(0, 16))
  return hex.match(/.{4}/g)!.join(' ')
}
