import type { Database } from 'sql.js'
import type { ContextoBD } from './repositorio'

/**
 * Adaptador que liga a interface `ContextoBD` do repositório ao sql.js.
 * Usado no worker e nos testes unitários (Node) — em ambos o sql.js corre in-memory.
 */
export function criarContextoSqlJs(db: Database): ContextoBD {
  function consultar(sql: string, params: unknown[] = []): Record<string, unknown>[] {
    const stmt = db.prepare(sql)
    try {
      stmt.bind(params)
      const linhas: Record<string, unknown>[] = []
      while (stmt.step()) {
        linhas.push(stmt.getAsObject() as Record<string, unknown>)
      }
      return linhas
    } finally {
      stmt.free()
    }
  }

  function executar(sql: string, params: unknown[] = []): { mudancas: number; ultimoId: number } {
    const stmt = db.prepare(sql)
    try {
      stmt.run(params)
      const mudancas = db.getRowsModified()
      const ultimoId = Number(consultar('SELECT last_insert_rowid() AS id')[0]?.id ?? 0)
      return { mudancas, ultimoId }
    } finally {
      stmt.free()
    }
  }

  function transacao<T>(fn: () => T): T {
    db.run('BEGIN')
    try {
      const resultado = fn()
      db.run('COMMIT')
      return resultado
    } catch (erro) {
      try {
        db.run('ROLLBACK')
      } catch {
        // ignora: a transação pode já ter terminado
      }
      throw erro
    }
  }

  return { consultar, executar, transacao }
}
