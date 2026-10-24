import { readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * POST /api/backup/reset -> apaga a base de dados atual e cria uma nova vazia,
 * aplicando o schema base (db/schema.sql). Operação irreversível.
 */
export default defineEventHandler(() => {
  const caminho = caminhoDaBase()

  fecharBase()

  rmSync(caminho, { force: true })
  rmSync(`${caminho}-wal`, { force: true })
  rmSync(`${caminho}-shm`, { force: true })

  // O schema vive em db/schema.sql, resolvido a partir do cwd (raiz do repo,
  // tanto em dev como na execução de `.output/server/index.mjs`).
  const schema = readFileSync(resolve(process.cwd(), 'db/schema.sql'), 'utf8')

  const db = useDatabase()
  db.exec(schema)

  return { ok: true }
})
