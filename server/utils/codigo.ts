import { randomBytes } from 'node:crypto'

// 6 caracteres alfanuméricos (sem ambíguos: 0/O, 1/I), ex.: "A1B2C3".
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function gerarCodigo(): string {
  const bytes = randomBytes(6)
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
}
