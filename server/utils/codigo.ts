import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

// Alfanuméricos sem ambíguos (0/O, 1/I), ex.: "A1B2C3". 32 símbolos, por isso
// `b % 32` não introduz enviesamento (256 é múltiplo de 32).
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Código aleatório (por omissão 6 caracteres: o ID do dispositivo). */
export function gerarCodigo(tamanho = 6): string {
  const bytes = randomBytes(tamanho)
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
}

/** Verdadeiro se `codigo` tem o formato de um código gerado (`tamanho` caracteres do alfabeto). */
export function ehCodigoValido(codigo: string, tamanho = 6): boolean {
  if (codigo.length !== tamanho) return false
  for (const c of codigo) if (!ALFABETO.includes(c)) return false
  return true
}

/**
 * Token secreto do dispositivo: 32 bytes em hex (64 caracteres), gerado no
 * browser. O servidor só guarda o SHA-256 (nunca o token em claro).
 */
export function ehTokenValido(token: unknown): token is string {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf-8').digest('hex')
}

/** Compara dois hashes hex em tempo constante. */
export function hashesIguais(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex')
  const bb = Buffer.from(b, 'hex')
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb)
}
