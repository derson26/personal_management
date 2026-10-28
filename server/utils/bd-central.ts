/**
 * Base de dados central no servidor (por código de partilha).
 *
 * Quando um utilizador decide partilhar os dados, é criada uma BD SQLite no
 * servidor identificada pelo código de partilha. Os dispositivos emparelhados
 * com esse código passam a ter uma réplica no browser (consulta offline) e
 * escrevem na BD central quando estão online.
 *
 * Usa o `sql.js` (mesma engine do browser) e reaproveita a camada
 * `repositorio.ts`/`operacoes.ts` (testável em Node) sobre o `ContextoBD`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { definirBaseIds, ESPACAMENTO } from '../../app/db/ids'
import type { ContextoBD } from '../../app/db/repositorio'
import { encriptarBlob, desencriptarBlob, obterChave } from './cifra-servidor'

// Lê o schema do disco (o ficheiro `db/schema.sql` está na raiz do projeto e é
// mantido no ambiente de runtime do Render).
const SCHEMA_SQL = readFileSync(join(process.cwd(), 'db/schema.sql'), 'utf-8')

const DIRETORIO = join(process.cwd(), '.data')

function caminhoDb(codigo: string): string {
  return join(DIRETORIO, `bd-${codigo}.sqlite`)
}

let SQL: SqlJsStatic | null = null
async function obterSql(): Promise<SqlJsStatic> {
  if (!SQL) {
    // O bundle do Nitro não inclui o ficheiro WASM do sql.js (só o JS); lê-se o
    // WASM diretamente do node_modules (presente no runtime do Render/Node).
    const wasmBinary = readFileSync(
      join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    )
    SQL = await initSqlJs({ wasmBinary })
  }
  return SQL
}

// Cache em memória: código -> { db, ctx }.
const cache = new Map<string, { db: Database; ctx: ContextoBD }>()

/**
 * Carrega a BD central do disco (se existir) e devolve a entrada em cache.
 * Se a cache estiver vazia (ex.: reinício do servidor) mas o ficheiro existir,
 * desencripta-o e repõe a cache — evita que `exportar` devolva `null` e o
 * cliente importe (apagando) a sua BD local por engano.
 */
async function carregarDoDisco(codigo: string): Promise<{ db: Database; ctx: ContextoBD } | null> {
  const existente = cache.get(codigo)
  if (existente) return existente

  const caminho = caminhoDb(codigo)
  if (!existsSync(caminho)) return null

  const sql = await obterSql()
  const db = new sql.Database(desencriptarBlob(readFileSync(caminho), obterChave(DIRETORIO)))
  db.run('PRAGMA foreign_keys = ON')
  const entrada = { db, ctx: criarContextoSqlJs(db) }
  cache.set(codigo, entrada)
  return entrada
}

/** Obtém (ou cria) o contexto da BD central de um código de partilha. */
export async function obterCtx(codigo: string): Promise<ContextoBD> {
  const carregada = await carregarDoDisco(codigo)
  if (carregada) return carregada.ctx

  const sql = await obterSql()
  const db = new sql.Database()
  db.run(SCHEMA_SQL)
  // IDs da BD central: usa um offset próprio para não colidir com os
  // dispositivos que escrevem diretamente na réplica.
  definirBaseIds(criarContextoSqlJs(db), ESPACAMENTO)
  db.run('PRAGMA foreign_keys = ON')

  const ctx = criarContextoSqlJs(db)
  cache.set(codigo, { db, ctx })
  return ctx
}

/** Devolve o contexto da BD central se já existir (sem criar uma nova). */
export async function obterCtxExistente(codigo: string): Promise<ContextoBD | null> {
  const carregada = await carregarDoDisco(codigo)
  return carregada ? carregada.ctx : null
}

/** Persiste a BD central de um código no disco (após uma mutação), cifrada. */
export function persistir(codigo: string): void {
  const existente = cache.get(codigo)
  if (!existente) return
  if (!existsSync(DIRETORIO)) mkdirSync(DIRETORIO, { recursive: true })
  writeFileSync(caminhoDb(codigo), encriptarBlob(existente.db.export(), obterChave(DIRETORIO)))
  existente.db.run('PRAGMA foreign_keys = ON')
}

/** Devolve o conteúdo completo da BD central (para a réplica do browser). */
export async function exportar(codigo: string): Promise<Uint8Array | null> {
  const carregada = await carregarDoDisco(codigo)
  if (!carregada) return null
  return carregada.db.export()
}

/** Verdadeiro se a BD central já existe (em cache ou no disco). */
export function existeCentral(codigo: string): boolean {
  return cache.has(codigo) || existsSync(caminhoDb(codigo))
}

/** Versão (mtime do ficheiro) da BD central — para o polling da sincronização. */
export function obterVersao(codigo: string): number {
  const caminho = caminhoDb(codigo)
  if (!existsSync(caminho)) return 0
  return Math.round(statSync(caminho).mtimeMs)
}

/** Substitui a BD central pelo conteúdo indicado (usado ao criar a partilha). */
export async function importar(codigo: string, bytes: Uint8Array): Promise<void> {
  const sql = await obterSql()
  // Re-verifica de forma atómica (depois do `await`, antes do `cache.set`): se
  // outra sincronização já criou a BD central entretanto, não sobrescreve.
  if (existeCentral(codigo)) return
  const db = new sql.Database(bytes)
  db.run('PRAGMA foreign_keys = ON')
  cache.set(codigo, { db, ctx: criarContextoSqlJs(db) })
  persistir(codigo)
}
