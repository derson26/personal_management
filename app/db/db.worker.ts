import initSqlJs from 'sql.js'
import type { Database, SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { SCHEMA_SQL } from './schema'
import { criarContextoSqlJs } from './contexto-sqljs'
import {
  configRecurso,
  criarRecurso,
  listarRecurso,
  obterRecurso,
  atualizarRecurso,
  removerRecurso,
  ErroRecurso,
  type Linha,
} from './repositorio'
import { investir, resgatar, transferencia } from './operacoes'

const NOME_FICHEIRO = 'pm.db'

let sqlPromise: Promise<SqlJsStatic> | null = null
let db: Database | null = null
let inicializarPromise: Promise<void> | null = null
let fila: Promise<void> = Promise.resolve()

/** Inicializa o sql.js exatamente uma vez (partilha a promise para evitar race). */
function obterSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs({ locateFile: () => wasmUrl })
  return sqlPromise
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

/** Inicializa a BD: carrega do OPFS ou cria uma nova com o schema (uma única vez). */
async function inicializar(): Promise<void> {
  inicializarPromise ??= inicializarImpl()
  await inicializarPromise
}

async function inicializarImpl(): Promise<void> {
  const sql = await obterSql()
  const bytes = await lerOpfs()
  if (bytes) {
    db = new sql.Database(bytes)
  } else {
    db = new sql.Database()
    db.run(SCHEMA_SQL)
  }
  // sql.js herda o padrão do SQLite (FK desligada); ativa-a por ligação.
  db.run('PRAGMA foreign_keys = ON')
}

/** Exporta a BD e reativa a FK (o `export()` fecha/reabre a ligação, perdendo-a). */
function exportarDb(): Uint8Array {
  const bytes = db!.export()
  db!.run('PRAGMA foreign_keys = ON')
  return bytes
}

async function persistir(): Promise<void> {
  await gravarOpfs(exportarDb())
}

/** Cabeçalho de ficheiro SQLite: "SQLite format 3\0" (16 bytes). */
function ehSqlite(bytes: Uint8Array): boolean {
  const magico = 'SQLite format 3\u0000'
  if (bytes.length < magico.length) return false
  for (let i = 0; i < magico.length; i += 1) {
    if (bytes[i] !== magico.charCodeAt(i)) return false
  }
  return true
}

/** Confirma que os bytes são uma cópia desta app (tem as tabelas esperadas). */
function validarBackup(bytes: Uint8Array, sql: SqlJsStatic): void {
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

type Mensagem =
  | { tipo: 'listar'; recurso: string; filtros?: Record<string, unknown>; id: number }
  | { tipo: 'obter'; recurso: string; chave: string | number; id: number }
  | { tipo: 'criar'; recurso: string; corpo: Record<string, unknown>; id: number }
  | { tipo: 'atualizar'; recurso: string; chave: string | number; corpo: Record<string, unknown>; id: number }
  | { tipo: 'remover'; recurso: string; chave: string | number; id: number }
  | { tipo: 'query'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'exec'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'salvar'; id: number }
  | { tipo: 'investir'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'resgatar'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'transferencia'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'exportar'; id: number }
  | { tipo: 'restaurar'; bytes: Uint8Array; id: number }
  | { tipo: 'apagar'; id: number }

function responder(id: number, dados: Record<string, unknown>) {
  self.postMessage({ tipo: 'resultado', id, ...dados })
}

async function lidar(mensagem: Mensagem): Promise<void> {
  try {
    if (!db) await inicializar()
    const ctx = criarContextoSqlJs(db)

    switch (mensagem.tipo) {
      case 'listar': {
        const config = configRecurso(mensagem.recurso)
        responder(mensagem.id, { linhas: listarRecurso(ctx, config, mensagem.filtros ?? {}) })
        break
      }
      case 'obter': {
        const config = configRecurso(mensagem.recurso)
        responder(mensagem.id, { linha: obterRecurso(ctx, config, mensagem.chave) })
        break
      }
      case 'criar': {
        const config = configRecurso(mensagem.recurso)
        const linha = criarRecurso(ctx, config, mensagem.corpo)
        // Persiste antes de responder para o cliente só considerar a operação
        // concluída quando já estiver gravada no OPFS (sem race com reload).
        await persistir()
        responder(mensagem.id, { linha })
        break
      }
      case 'atualizar': {
        const config = configRecurso(mensagem.recurso)
        const linha = atualizarRecurso(ctx, config, mensagem.chave, mensagem.corpo)
        await persistir()
        responder(mensagem.id, { linha })
        break
      }
      case 'remover': {
        const config = configRecurso(mensagem.recurso)
        const resultado = removerRecurso(ctx, config, mensagem.chave)
        await persistir()
        responder(mensagem.id, resultado)
        break
      }
      case 'query': {
        responder(mensagem.id, { linhas: ctx.consultar(mensagem.sql, mensagem.params ?? []) })
        break
      }
      case 'exec': {
        const resultado = ctx.executar(mensagem.sql, mensagem.params ?? [])
        await persistir()
        responder(mensagem.id, { mudancas: resultado.mudancas })
        break
      }
      case 'salvar': {
        await persistir()
        responder(mensagem.id, {})
        break
      }
      case 'investir': {
        const resultado = investir(ctx, mensagem.corpo)
        await persistir()
        responder(mensagem.id, resultado)
        break
      }
      case 'resgatar': {
        const resultado = resgatar(ctx, mensagem.corpo)
        await persistir()
        responder(mensagem.id, resultado)
        break
      }
      case 'transferencia': {
        const resultado = transferencia(ctx, mensagem.corpo)
        await persistir()
        responder(mensagem.id, resultado)
        break
      }
      case 'exportar': {
        responder(mensagem.id, { bytes: exportarDb() })
        break
      }
      case 'restaurar': {
        const sql = await obterSql()
        validarBackup(mensagem.bytes, sql)
        db?.close()
        db = new sql.Database(mensagem.bytes)
        db.run('PRAGMA foreign_keys = ON')
        await persistir()
        const ctxNovo = criarContextoSqlJs(db)
        const contas = Number(ctxNovo.consultar('SELECT COUNT(*) AS n FROM Conta')[0]?.n ?? 0)
        responder(mensagem.id, { ok: true, contas })
        break
      }
      case 'apagar': {
        const sql = await obterSql()
        db?.close()
        db = new sql.Database()
        db.run(SCHEMA_SQL)
        db.run('PRAGMA foreign_keys = ON')
        await persistir()
        responder(mensagem.id, { ok: true })
        break
      }
    }
  } catch (erro) {
    responder(mensagem.id, { erro: erro instanceof Error ? erro.message : String(erro) })
  }
}

self.onmessage = (evento: MessageEvent<Mensagem>) => {
  // Processa as mensagens em fila para evitar corridas entre operações
  // (em particular o `db.export()` em persistir fecha/reabre a ligação).
  fila = fila
    .then(() => lidar(evento.data))
    .catch(() => {})
}
