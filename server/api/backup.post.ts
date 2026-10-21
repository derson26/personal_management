import Database from 'better-sqlite3'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Cabeçalho de ficheiro SQLite: "SQLite format 3\0" (16 bytes). */
const MAGIC_SQLITE = Buffer.from('SQLite format 3\0', 'utf8')

function ehSqlite(dados: Buffer): boolean {
  return dados.length >= MAGIC_SQLITE.length && dados.subarray(0, MAGIC_SQLITE.length).equals(MAGIC_SQLITE)
}

/** Abre o ficheiro numa BD temporária (readonly) e confirma que é uma cópia desta app. */
function validarBackup(dados: Buffer): void {
  const dir = mkdtempSync(join(tmpdir(), 'pm-restaurar-'))
  const tmp = join(dir, 'restauro.db')
  let tmpDb: Database.Database | null = null
  try {
    writeFileSync(tmp, dados)
    tmpDb = new Database(tmp, { readonly: true, fileMustExist: true })

    const nomes = (
      tmpDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((linha) => linha.name)

    if (!nomes.includes('Conta') || !nomes.includes('Movimento')) {
      throw createError({
        statusCode: 400,
        statusMessage: 'O ficheiro não parece ser uma cópia desta app (tabelas em falta).',
      })
    }
  } catch (erro) {
    // Se já é um createError (mensagem amigável), re-lança; senão é erro de abertura/leitura.
    if ((erro as { statusCode?: number }).statusCode) throw erro
    throw createError({ statusCode: 400, statusMessage: 'O ficheiro não é uma base de dados SQLite válida.' })
  } finally {
    tmpDb?.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * POST /api/backup -> restaura a base de dados a partir de um ficheiro enviado
 * (multipart, campo `ficheiro`). Substitui o ficheiro atual e reabre a ligação.
 */
export default defineEventHandler(async (event) => {
  const partes = await readMultipartFormData(event)
  const ficheiro = partes?.find((parte) => parte.name === 'ficheiro')
  if (!ficheiro?.data?.length) {
    throw createError({ statusCode: 400, statusMessage: 'Nenhum ficheiro enviado.' })
  }

  const dados = Buffer.from(ficheiro.data)

  if (!ehSqlite(dados)) {
    throw createError({ statusCode: 400, statusMessage: 'O ficheiro não é uma base de dados SQLite válida.' })
  }

  validarBackup(dados)

  // Fecha a ligação atual, substitui o ficheiro e remove WAL/SHM antigos
  // para não misturar o journal do ficheiro anterior com a nova BD.
  const caminho = caminhoDaBase()
  fecharBase()
  writeFileSync(caminho, dados)
  rmSync(`${caminho}-wal`, { force: true })
  rmSync(`${caminho}-shm`, { force: true })

  const db = useDatabase()
  const contas = (db.prepare('SELECT COUNT(*) AS n FROM Conta').get() as { n: number }).n

  return { ok: true, contas }
})
