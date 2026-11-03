/**
 * Validação de cópias de segurança (ficheiros SQLite) antes de as restaurar.
 * Extraído do worker para ser testável em Node.
 */
import type { SqlJsStatic } from 'sql.js'
import { criarContextoSqlJs } from './contexto-sqljs'
import { ErroRecurso } from './repositorio'

/** Cabeçalho de ficheiro SQLite: "SQLite format 3\0" (16 bytes). */
export function ehSqlite(bytes: Uint8Array): boolean {
  const magico = 'SQLite format 3\u0000'
  if (bytes.length < magico.length) return false
  for (let i = 0; i < magico.length; i += 1) {
    if (bytes[i] !== magico.charCodeAt(i)) return false
  }
  return true
}

/** Confirma que os bytes são uma cópia desta app (tem as tabelas esperadas). */
export function validarBackup(bytes: Uint8Array, sql: SqlJsStatic): void {
  if (!ehSqlite(bytes)) {
    throw new ErroRecurso('O ficheiro não é uma base de dados SQLite válida.')
  }
  const temporaria = new sql.Database(bytes)
  try {
    const tabelas = criarContextoSqlJs(temporaria)
      .consultar("SELECT name FROM sqlite_master WHERE type = 'table'")
      .map((linha) => linha.name)
    if (!tabelas.includes('Conta') || !tabelas.includes('Movimento')) {
      throw new ErroRecurso('O ficheiro não parece ser uma cópia desta app (tabelas em falta).')
    }
  } finally {
    temporaria.close()
  }
}
