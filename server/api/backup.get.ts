import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * GET /api/backup -> descarrega uma cópia consistente da base de dados.
 * Usa o `.backup()` do better-sqlite3, que produz um snapshot coerente mesmo
 * com o WAL ativo.
 */
export default defineEventHandler(async (event) => {
  const db = useDatabase()

  const dir = mkdtempSync(join(tmpdir(), 'pm-backup-'))
  const ficheiro = join(dir, 'backup.db')
  try {
    await db.backup(ficheiro)
    const dados = readFileSync(ficheiro)

    const data = new Date().toISOString().slice(0, 10)
    setHeader(event, 'Content-Type', 'application/vnd.sqlite3')
    setHeader(event, 'Content-Disposition', `attachment; filename="backup-${data}.db"`)
    return dados
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
