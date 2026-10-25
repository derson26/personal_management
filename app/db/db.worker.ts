import initSqlJs from 'sql.js'
import type { Database, SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { SCHEMA_SQL } from './schema'

const NOME_FICHEIRO = 'pm.db'

let SQL: SqlJsStatic | null = null
let db: Database | null = null

async function obterSql(): Promise<SqlJsStatic> {
  if (!SQL) {
    SQL = await initSqlJs({ locateFile: () => wasmUrl })
  }
  return SQL
}

/** Lê o ficheiro da BD do OPFS (ou null se ainda não existir). */
async function lerOpfs(): Promise<Uint8Array | null> {
  try {
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle(NOME_FICHEIRO)

    // Acesso síncrono (mais rápido) quando disponível em workers modernos;
    // caso contrário cai no `getFile()` assíncrono (cobre Safari mais antigo).
    if (typeof handle.createSyncAccessHandle === 'function') {
      const access = await handle.createSyncAccessHandle()
      try {
        const tamanho = access.getSize()
        if (tamanho === 0) return null
        const buffer = new Uint8Array(tamanho)
        access.read(buffer, { at: 0 })
        return buffer
      } finally {
        access.close()
      }
    }

    const ficheiro = await handle.getFile()
    return new Uint8Array(await ficheiro.arrayBuffer())
  } catch {
    return null
  }
}

/** Grava o ficheiro da BD no OPFS. */
async function gravarOpfs(bytes: Uint8Array): Promise<void> {
  const root = await navigator.storage.getDirectory()
  const handle = await root.getFileHandle(NOME_FICHEIRO, { create: true })

  if (typeof handle.createSyncAccessHandle === 'function') {
    const access = await handle.createSyncAccessHandle()
    try {
      access.truncate(0)
      access.write(bytes, { at: 0 })
      access.flush()
    } finally {
      access.close()
    }
    return
  }

  const gravador = await handle.createWritable()
  try {
    await gravador.write(bytes)
  } finally {
    await gravador.close()
  }
}

/** Inicializa a BD: carrega do OPFS ou cria uma nova com o schema. */
async function inicializar(): Promise<void> {
  const sql = await obterSql()
  const bytes = await lerOpfs()
  if (bytes) {
    db = new sql.Database(bytes)
  } else {
    db = new sql.Database()
    db.run(SCHEMA_SQL)
  }
}

function consultar(sql: string, params: unknown[]): unknown[] {
  const stmt = db!.prepare(sql)
  try {
    stmt.bind(params)
    const linhas: unknown[] = []
    while (stmt.step()) {
      linhas.push(stmt.getAsObject())
    }
    return linhas
  } finally {
    stmt.free()
  }
}

function executar(sql: string, params: unknown[]): number {
  const stmt = db!.prepare(sql)
  try {
    stmt.run(params)
    return db!.getRowsModified()
  } finally {
    stmt.free()
  }
}

type Mensagem =
  | { tipo: 'query'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'exec'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'salvar'; id: number }

function responder(id: number, dados: { linhas?: unknown[]; mudancas?: number; erro?: string }) {
  self.postMessage({ tipo: 'resultado', id, ...dados })
}

async function lidar(mensagem: Mensagem): Promise<void> {
  try {
    if (!db) await inicializar()

    if (mensagem.tipo === 'query') {
      responder(mensagem.id, { linhas: consultar(mensagem.sql, mensagem.params ?? []) })
    } else if (mensagem.tipo === 'exec') {
      responder(mensagem.id, { mudancas: executar(mensagem.sql, mensagem.params ?? []) })
    } else if (mensagem.tipo === 'salvar') {
      await gravarOpfs(db!.export())
      responder(mensagem.id, {})
    }
  } catch (erro) {
    responder(mensagem.id, { erro: erro instanceof Error ? erro.message : String(erro) })
  }
}

self.onmessage = (evento: MessageEvent<Mensagem>) => {
  lidar(evento.data)
}
