// Creates the SQLite database file (and parent dir) if missing, and applies
// baseline pragmas. Schema/tables are managed later (via the `sqlite` MCP server
// or server code). Run with: npm run db:init
import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'

const configured = process.env.SQLITE_PATH || 'data/app.db'
const file = isAbsolute(configured) ? configured : resolve(process.cwd(), configured)

mkdirSync(dirname(file), { recursive: true })

const db = new Database(file)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.close()

console.log(`SQLite database ready at ${file}`)
