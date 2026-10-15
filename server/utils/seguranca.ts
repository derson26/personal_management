/**
 * Password da área de segurança.
 *
 * Guardada como hash scrypt no formato `scrypt$<salt hex>$<hash hex>` — nunca
 * em claro. A tabela tem uma única linha (id_seguranca = 1).
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const TAMANHO_HASH = 64

export function gerarHash(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, TAMANHO_HASH).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verificarPassword(password: string, guardado: string): boolean {
  const [algoritmo, salt, hash] = guardado.split('$')
  if (algoritmo !== 'scrypt' || !salt || !hash) return false

  const calculado = scryptSync(password, salt, TAMANHO_HASH)
  const esperado = Buffer.from(hash, 'hex')
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado)
}

export function lerPasswordGuardada(): string | null {
  const linha = useDatabase()
    .prepare('SELECT password FROM Seguranca ORDER BY id_seguranca LIMIT 1')
    .get() as { password: string } | undefined
  return linha?.password ?? null
}

export function substituirPassword(hash: string): void {
  const db = useDatabase()
  db.prepare('DELETE FROM Seguranca').run()
  db.prepare('INSERT INTO Seguranca (password) VALUES (?)').run(hash)
}
