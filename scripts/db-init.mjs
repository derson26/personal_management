// Creates the SQLite database file (and parent dir) if missing, applies baseline
// pragmas, and seeds the schema from db/schema.sql when the database has no tables.
// Run with: npm run db:init
import Database from 'better-sqlite3'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'

const configured = process.env.SQLITE_PATH || 'data/app.db'
const file = isAbsolute(configured) ? configured : resolve(process.cwd(), configured)

mkdirSync(dirname(file), { recursive: true })

const db = new Database(file)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

const userTables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
  .all()

if (userTables.length === 0) {
  const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
  db.exec(schema)
  console.log(`Schema base aplicado a partir de db/schema.sql`)
} else {
  console.log(`Base de dados já tem ${userTables.length} tabela(s); schema não foi tocado`)
}

db.close()

console.log(`SQLite database ready at ${file}`)
