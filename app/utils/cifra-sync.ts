/**
 * Encriptação ponta-a-ponta da sincronização (ECDH P-256 + AES-GCM).
 *
 * Cada dispositivo tem um par de chaves ECDH persistente (guardado no
 * `localStorage`). Ao sincronizar, os dois dispositivos trocam as chaves
 * públicas (retransmitidas pelo servidor) e derivam uma chave AES-GCM
 * partilhada. O servidor só vê chaves públicas e blobs cifrados — não
 * consegue ler os eventos financeiros.
 */

const CHAVE_PRIVADA = 'pm.sync.chavePrivada'
const CHAVE_PUBLICA = 'pm.sync.chavePublica'

function b64paraBytes(b64: string): Uint8Array {
  const binario = atob(b64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

function bytesParaB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let binario = ''
  for (let i = 0; i < arr.length; i++) binario += String.fromCharCode(arr[i])
  return btoa(binario)
}

// Cache da geração/carregamento do par de chaves. Evita que chamadas
// concorrentes gerem pares diferentes (race), o que quebrava a ECDH.
let parCache: Promise<CryptoKeyPair> | null = null

/** Obtém (ou gera) o par de chaves ECDH P-256 deste dispositivo. */
function obterParChaves(): Promise<CryptoKeyPair> {
  if (!parCache) {
    parCache = (async () => {
      const privada = localStorage.getItem(CHAVE_PRIVADA)
      const publica = localStorage.getItem(CHAVE_PUBLICA)

      if (privada && publica) {
        const privateKey = await crypto.subtle.importKey(
          'pkcs8',
          b64paraBytes(privada),
          { name: 'ECDH', namedCurve: 'P-256' },
          false,
          ['deriveKey', 'deriveBits'],
        )
        const publicKey = await crypto.subtle.importKey(
          'raw',
          b64paraBytes(publica),
          { name: 'ECDH', namedCurve: 'P-256' },
          false,
          [],
        )
        return { privateKey, publicKey }
      }

      const par = await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveKey', 'deriveBits'],
      )
      // A chave privada usa PKCS#8 (o formato 'raw' não é suportado para chaves
      // privadas ECDH); a pública usa 'raw' (o ponto EC não comprimido).
      localStorage.setItem(CHAVE_PRIVADA, bytesParaB64(await crypto.subtle.exportKey('pkcs8', par.privateKey)))
      localStorage.setItem(CHAVE_PUBLICA, bytesParaB64(await crypto.subtle.exportKey('raw', par.publicKey)))
      return par
    })()
  }
  return parCache
}

/** Chave pública deste dispositivo (base64) para partilhar com o par. */
export async function obterChavePublica(): Promise<string> {
  await obterParChaves()
  return localStorage.getItem(CHAVE_PUBLICA)!
}

/** Deriva a chave AES-GCM partilhada a partir da chave pública do par. */
export async function derivarChaveAes(chavePublicaPar: string): Promise<CryptoKey> {
  const par = await obterParChaves()
  const publicaPar = await crypto.subtle.importKey(
    'raw',
    b64paraBytes(chavePublicaPar),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: publicaPar },
    par.privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** Encripta texto com AES-GCM; devolve JSON `{ iv, dados }` em base64. */
export async function encriptarSync(texto: string, chave: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cifrado = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    chave,
    new TextEncoder().encode(texto),
  )
  return JSON.stringify({ iv: bytesParaB64(iv), dados: bytesParaB64(cifrado) })
}

/** Desencripta o payload produzido por `encriptarSync`. */
export async function desencriptarSync(payload: string, chave: CryptoKey): Promise<string> {
  const { iv, dados } = JSON.parse(payload) as { iv: string; dados: string }
  const claro = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64paraBytes(iv) },
    chave,
    b64paraBytes(dados),
  )
  return new TextDecoder().decode(claro)
}
