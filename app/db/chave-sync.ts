/**
 * Chave de sincronização + cifra ponta-a-ponta dos eventos.
 *
 * A sincronização é zero-knowledge: cada mutação local (na tabela `Evento`) é
 * serializada para JSON e cifrada com AES-256-GCM usando uma **chave de
 * sincronização** partilhada entre os dispositivos do mesmo grupo. O servidor
 * só guarda o `payload` cifrado (base64), nunca vê o conteúdo dos eventos.
 *
 * A chave de sincronização é um segredo dedicado (256 bits, hex de 64 chars),
 * independente do PIN e da chave de recuperação. É gerada no primeiro
 * dispositivo do grupo e transferida manualmente (código/QR) para os restantes
 * durante o emparelhamento.
 *
 * Formato do payload (base64 do blob):
 *   versão(1) | nonce(12) | ciphertext(+ tag GCM)
 */

const VERSAO_PAYLOAD = 1
const NONCE_BYTES = 12
const CHAVE_BYTES = 32

const ALGORITMO_AES_GCM: AesGcmParams = { name: 'AES-GCM' }

/** Gera uma chave de sincronização aleatória (hex, 256 bits). */
export function gerarChaveSyncHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CHAVE_BYTES))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Valida que a chave tem exatamente 64 caracteres hex. */
export function ehChaveSyncValida(hex: string): boolean {
  return /^[0-9a-f]{64}$/i.test(hex)
}

/** Importa a chave de sincronização (hex) como chave AES-GCM. */
export async function importarChaveSync(hex: string): Promise<CryptoKey> {
  const bytes = new Uint8Array(CHAVE_BYTES)
  for (let i = 0; i < CHAVE_BYTES; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

function bytesParaBase64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i += 1) binario += String.fromCharCode(bytes[i])
  return btoa(binario)
}

function base64ParaBytes(base64: string): Uint8Array {
  const binario = atob(base64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i)
  return bytes
}

/** Cifra texto com uma chave AES-GCM e devolve o payload em base64. */
export async function cifrarTexto(chave: CryptoKey, texto: string): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ ...ALGORITMO_AES_GCM, iv: nonce }, chave, new TextEncoder().encode(texto)),
  )

  const blob = new Uint8Array(1 + NONCE_BYTES + ciphertext.length)
  blob[0] = VERSAO_PAYLOAD
  blob.set(nonce, 1)
  blob.set(ciphertext, 1 + NONCE_BYTES)
  return bytesParaBase64(blob)
}

/** Desencripta um payload (base64) devolvendo o texto original. */
export async function decifrarTexto(chave: CryptoKey, payload: string): Promise<string> {
  const blob = base64ParaBytes(payload)
  if (blob.length < 1 + NONCE_BYTES || blob[0] !== VERSAO_PAYLOAD) {
    throw new Error('Formato de payload de sincronização desconhecido.')
  }
  const nonce = blob.slice(1, 1 + NONCE_BYTES)
  const ciphertext = blob.slice(1 + NONCE_BYTES)
  const claro = await crypto.subtle.decrypt({ ...ALGORITMO_AES_GCM, iv: nonce }, chave, ciphertext)
  return new TextDecoder().decode(claro)
}
