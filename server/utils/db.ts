import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'

// Cache the connection on globalThis so Nuxt dev HMR does not open a new
// handle (and a new WAL lock) on every reload.
const globalForDb = globalThis as unknown as { __pmDb?: Database.Database }

/** Caminho absoluto do ficheiro SQLite (a partir de runtimeConfig.sqlitePath). */
export function caminhoDaBase(): string {
  const configured = useRuntimeConfig().sqlitePath
  return isAbsolute(configured) ? configured : resolve(process.cwd(), configured)
}

/** Fecha a ligação atual e limpa a cache (usado antes de substituir o ficheiro). */
export function fecharBase(): void {
  if (globalForDb.__pmDb) {
    globalForDb.__pmDb.close()
    globalForDb.__pmDb = undefined
  }
}

/**
 * Returns the shared better-sqlite3 connection, creating the database file and
 * its parent directory on first use. Path comes from runtimeConfig.sqlitePath
 * (env `SQLITE_PATH`), resolved relative to the process working directory.
 */
export function useDatabase(): Database.Database {
  if (globalForDb.__pmDb) return globalForDb.__pmDb

  const file = caminhoDaBase()

  mkdirSync(dirname(file), { recursive: true })

  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  globalForDb.__pmDb = db
  return db
}
