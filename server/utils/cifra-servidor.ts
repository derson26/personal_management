/**
 * Encriptação em repouso da base central no servidor.
 *
 * Os ficheiros `bd-*.sqlite` são guardados cifrados com AES-256-GCM usando uma
 * chave-mestre do servidor, para que alguém que leia os ficheiros do disco
 * (sem a chave) não consiga ler os dados. A chave vem da variável de ambiente
 * `DATA_KEY` (hex, 64 caracteres) ou, se não existir, é gerada e guardada em
 * `.data/key` (permissões 0600).
 *
 * Formato do ficheiro cifrado:
 *   "PMENC1"(6) | nonce(12) | ciphertext | tag(16)
 *
 * Ficheiros antigos (sem o prefixo) são lidos como crus (retrocompatibilidade).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ALGORITMO = 'aes-256-gcm'
const NONCE_BYTES = 12
const KEY_BYTES = 32
const TAG_BYTES = 16
const MAGIC = Buffer.from('PMENC1', 'ascii')

let chave: Buffer | null = null

/** Obtém (ou gera) a chave-mestre do servidor. */
export function obterChave(diretorio: string): Buffer {
  if (chave) return chave

  const env = process.env.DATA_KEY
  if (env && /^[0-9a-fA-F]{64}$/.test(env)) {
    chave = Buffer.from(env, 'hex')
    return chave
  }

  const caminho = join(diretorio, 'key')
  if (existsSync(caminho)) {
    const guardada = Buffer.from(readFileSync(caminho, 'utf-8').trim(), 'hex')
    if (guardada.length === KEY_BYTES) {
      chave = guardada
      return chave
    }
  }

  chave = randomBytes(KEY_BYTES)
  if (!existsSync(diretorio)) mkdirSync(diretorio, { recursive: true })
  writeFileSync(caminho, chave.toString('hex') + '\n', { encoding: 'utf-8', mode: 0o600 })
  return chave
}

/** Verdadeiro se o blob tem a marca de encriptação. */
export function ehEncriptado(dados: Buffer): boolean {
  return dados.length > MAGIC.length && dados.subarray(0, MAGIC.length).equals(MAGIC)
}

/** Encripta os bytes da BD com a chave indicada. */
export function encriptarBlob(bytes: Uint8Array, chave: Buffer): Buffer {
  const nonce = randomBytes(NONCE_BYTES)
  const cifra = createCipheriv(ALGORITMO, chave, nonce)
  const encriptado = Buffer.concat([cifra.update(Buffer.from(bytes)), cifra.final()])
  const tag = cifra.getAuthTag()
  return Buffer.concat([MAGIC, nonce, encriptado, tag])
}

/** Desencripta um blob cifrado; devolve o original se não estiver cifrado. */
export function desencriptarBlob(dados: Buffer, chave: Buffer): Uint8Array {
  if (!ehEncriptado(dados)) return new Uint8Array(dados)

  const nonce = dados.subarray(MAGIC.length, MAGIC.length + NONCE_BYTES)
  const tag = dados.subarray(dados.length - TAG_BYTES)
  const ciphertext = dados.subarray(MAGIC.length + NONCE_BYTES, dados.length - TAG_BYTES)

  const decifra = createDecipheriv(ALGORITMO, chave, nonce)
  decifra.setAuthTag(tag)
  const claro = Buffer.concat([decifra.update(ciphertext), decifra.final()])
  return new Uint8Array(claro)
}
