import type { BindParams, Database } from 'sql.js'
import type { ContextoBD } from './repositorio'
import { ESPACAMENTO } from './ids'

/**
 * Adaptador que liga a interface `ContextoBD` do repositório ao sql.js.
 * Usado no worker e nos testes unitários (Node) — em ambos o sql.js corre in-memory.
 *
 * `offset` é o primeiro ID deste dispositivo (para gerar IDs explícitos no
 * intervalo próprio); quando é 0, `proximoId` devolve 0 e o repositório usa o
 * AUTOINCREMENT normal do SQLite.
 */
export function criarContextoSqlJs(db: Database, offset = 0): ContextoBD {
  function consultar(sql: string, params: unknown[] = []): Record<string, unknown>[] {
    const stmt = db.prepare(sql)
    try {
      stmt.bind(params as BindParams)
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
      stmt.run(params as BindParams)
      const mudancas = db.getRowsModified()
      const ultimoId = Number(consultar('SELECT last_insert_rowid() AS id')[0]?.id ?? 0)
      return { mudancas, ultimoId }
    } finally {
      stmt.free()
    }
  }

  // Profundidade das transações abertas: uma transação dentro de outra usa um
  // SAVEPOINT (o SQLite não aceita BEGIN dentro de BEGIN).
  let profundidade = 0

  function transacao<T>(fn: () => T): T {
    const ponto = `pm_sp_${profundidade}`
    db.run(profundidade === 0 ? 'BEGIN' : `SAVEPOINT ${ponto}`)
    profundidade++
    try {
      const resultado = fn()
      profundidade--
      db.run(profundidade === 0 ? 'COMMIT' : `RELEASE ${ponto}`)
      return resultado
    } catch (erro) {
      profundidade--
      try {
        if (profundidade === 0) db.run('ROLLBACK')
        else db.run(`ROLLBACK TO ${ponto}; RELEASE ${ponto}`)
      } catch {
        // ignora: a transação pode já ter terminado
      }
      throw erro
    }
  }

  function proximoId(tabela: string, chave: string): number {
    if (!offset) return 0
    // Maior ID próprio (dentro do intervalo deste dispositivo) + 1. IDs
    // importados de outros dispositivos ficam noutros intervalos e são ignorados.
    const maxLocal = Number(
      consultar(
        `SELECT COALESCE(MAX(${chave}), 0) AS m FROM ${tabela} WHERE ${chave} > ? AND ${chave} <= ?`,
        [offset, offset + ESPACAMENTO],
      )[0]?.m ?? 0,
    )
    return Math.max(offset, maxLocal) + 1
  }

  return { consultar, executar, transacao, proximoId }
}
