/**
 * Web Worker de leitura: guarda e lê a fotografia (snapshot) do espaço atual.
 *
 * Os dados vivem no servidor; o browser recebe uma cópia completa da base
 * SQLite do espaço e guarda-a no OPFS. Todas as leituras das páginas (listar,
 * obter, consultas) são feitas aqui, sobre essa cópia — por isso a app abre e
 * mostra tudo também sem internet (só leitura). As escritas vão ao servidor
 * (`cliente.ts`), que devolve uma fotografia nova.
 *
 * Também lê a base antiga deste dispositivo (`pm.db`, do tempo em que os dados
 * viviam só no browser) para a importar para a conta.
 */
import initSqlJs from 'sql.js'
import type { Database, SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { criarContextoSqlJs } from './contexto-sqljs'
import { configRecurso, listarRecurso, obterRecurso } from './repositorio'
import { desencriptarComPin, estaEncriptado } from './cifra'
import { ehSqlite } from './backup'
import { OpfsStorage, type Storage } from './storage'

type Filtros = Record<string, unknown>

/** Base antiga (dados só no browser) e o nome que fica depois de importada. */
const NOME_LEGADO = 'pm.db'
const NOME_LEGADO_IMPORTADO = 'pm.legado-importado.db'
const PREFIXO_FOTOGRAFIA = 'pm.espaco.'

const storage: Storage = new OpfsStorage()

let sqlPromise: Promise<SqlJsStatic> | null = null
let db: Database | null = null
/** Espaço da fotografia aberta e a sua versão. */
let aberto: { chave: string; versao: number } | null = null

function obterSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs({ locateFile: () => wasmUrl })
  return sqlPromise
}

function nomeFotografia(chave: string): string {
  return `${PREFIXO_FOTOGRAFIA}${chave}.db`
}

function nomeVersao(chave: string): string {
  return `${PREFIXO_FOTOGRAFIA}${chave}.versao`
}

async function abrirBytes(bytes: Uint8Array): Promise<void> {
  const sql = await obterSql()
  db?.close()
  db = new sql.Database(bytes)
  db.run('PRAGMA foreign_keys = ON')
}

function ctx() {
  if (!db) throw new Error('Os dados ainda não foram carregados.')
  return criarContextoSqlJs(db)
}

type Mensagem =
  | { tipo: 'abrir'; chave: string; id: number }
  | { tipo: 'carregar'; chave: string; bytes: Uint8Array; versao: number; id: number }
  | { tipo: 'listar'; recurso: string; filtros?: Filtros; id: number }
  | { tipo: 'obter'; recurso: string; chave: string | number; id: number }
  | { tipo: 'query'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'exportar'; id: number }
  | { tipo: 'esquecer'; id: number }
  | { tipo: 'legado'; id: number }
  | { tipo: 'ler-legado'; pin?: string; id: number }
  | { tipo: 'arquivar-legado'; id: number }

function responder(id: number, dados: Record<string, unknown>, transferir: Transferable[] = []) {
  self.postMessage({ tipo: 'resultado', id, ...dados }, { transfer: transferir })
}

async function lidar(m: Mensagem): Promise<void> {
  try {
    switch (m.tipo) {
      case 'abrir': {
        // Abre a fotografia guardada deste espaço (se existir): a app mostra os
        // dados de imediato, mesmo sem internet.
        if (aberto?.chave === m.chave && db) {
          responder(m.id, { versao: aberto.versao, existe: true })
          break
        }
        // O WASM do sql.js carrega em paralelo com a leitura do OPFS.
        void obterSql().catch(() => {})
        const [bytes, versaoBytes] = await Promise.all([
          storage.ler(nomeFotografia(m.chave)),
          storage.ler(nomeVersao(m.chave)),
        ])
        if (bytes && ehSqlite(bytes)) {
          await abrirBytes(bytes)
          const versao = Number(new TextDecoder().decode(versaoBytes ?? new Uint8Array())) || 0
          aberto = { chave: m.chave, versao }
          responder(m.id, { versao, existe: true })
        } else {
          db?.close()
          db = null
          aberto = null
          responder(m.id, { versao: -1, existe: false })
        }
        break
      }
      case 'carregar': {
        if (!ehSqlite(m.bytes)) throw new Error('Fotografia inválida recebida do servidor.')
        await abrirBytes(m.bytes)
        aberto = { chave: m.chave, versao: m.versao }
        await storage.gravar(nomeFotografia(m.chave), m.bytes)
        await storage.gravar(nomeVersao(m.chave), new TextEncoder().encode(String(m.versao)))
        responder(m.id, { ok: true })
        break
      }
      case 'listar':
        responder(m.id, { linhas: listarRecurso(ctx(), configRecurso(m.recurso), m.filtros ?? {}) })
        break
      case 'obter':
        responder(m.id, { linha: obterRecurso(ctx(), configRecurso(m.recurso), m.chave) })
        break
      case 'query':
        responder(m.id, { linhas: ctx().consultar(m.sql, m.params ?? []) })
        break
      case 'exportar': {
        if (!db) throw new Error('Os dados ainda não foram carregados.')
        const bytes = db.export()
        db.run('PRAGMA foreign_keys = ON')
        responder(m.id, { bytes }, [bytes.buffer])
        break
      }
      case 'esquecer': {
        // Terminar sessão: apaga as fotografias guardadas neste dispositivo.
        db?.close()
        db = null
        aberto = null
        for (const nome of await storage.listar(PREFIXO_FOTOGRAFIA)) await storage.apagar(nome)
        responder(m.id, { ok: true })
        break
      }
      case 'legado': {
        const bytes = await storage.ler(NOME_LEGADO)
        const existe = !!bytes && (estaEncriptado(bytes) || ehSqlite(bytes))
        responder(m.id, { existe, encriptado: !!bytes && estaEncriptado(bytes) })
        break
      }
      case 'ler-legado': {
        const bytes = await storage.ler(NOME_LEGADO)
        if (!bytes) throw new Error('Não há dados antigos neste dispositivo.')
        const claros = estaEncriptado(bytes) ? (await desencriptarComPin(bytes, m.pin ?? '')).dbBytes : bytes
        if (!ehSqlite(claros)) throw new Error('O ficheiro não é uma base de dados SQLite válida.')
        responder(m.id, { bytes: claros })
        break
      }
      case 'arquivar-legado': {
        // Mantém uma cópia (por segurança) mas deixa de oferecer a importação.
        const bytes = await storage.ler(NOME_LEGADO)
        if (bytes) {
          await storage.gravar(NOME_LEGADO_IMPORTADO, bytes)
          await storage.apagar(NOME_LEGADO)
        }
        responder(m.id, { ok: true })
        break
      }
    }
  } catch (erro) {
    responder(m.id, { erro: erro instanceof Error ? erro.message : String(erro) })
  }
}

let fila: Promise<void> = Promise.resolve()
self.onmessage = (evento: MessageEvent<Mensagem>) => {
  const mensagem = evento.data
  // Em fila: uma fotografia nova nunca é substituída a meio de uma leitura.
  fila = fila.then(() => lidar(mensagem)).catch(() => {})
}
