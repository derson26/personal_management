/**
 * Base de dados do servidor (contas, sessões, espaços, membros e convites).
 *
 * - Com `DATABASE_URL` (produção, ex.: Neon): Postgres via `pg`.
 * - Sem ela (desenvolvimento/testes): PGlite (Postgres em WASM) guardado em
 *   `.data/pglite` (ou `PM_DATA_DIR`). O SQL é o mesmo nos dois casos.
 *
 * Os testes injetam um executor próprio com `definirBd()`.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'

export type Linha = Record<string, unknown>
export type Consulta = (sql: string, params?: unknown[]) => Promise<{ rows: Linha[] }>
export type ExecutorPg = {
  consulta: Consulta
  transacao<T>(fn: (consulta: Consulta) => Promise<T>): Promise<T>
}

/**
 * Emails que são sempre admin (variável `PM_ADMIN_EMAILS`, separados por
 * vírgulas). Serve para criar o primeiro admin; os seguintes são nomeados na
 * página /admin.
 */
export function emailsAdmin(): string[] {
  return (process.env.PM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
}

let executor: ExecutorPg | null = null
let pronto: Promise<void> | null = null

function executorPostgres(url: string): ExecutorPg {
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 5 })
  return {
    consulta: (sql, params) => pool.query(sql, params),
    async transacao(fn) {
      const cliente = await pool.connect()
      try {
        await cliente.query('BEGIN')
        const resultado = await fn((sql, params) => cliente.query(sql, params))
        await cliente.query('COMMIT')
        return resultado
      } catch (erro) {
        await cliente.query('ROLLBACK').catch(() => {})
        throw erro
      } finally {
        cliente.release()
      }
    },
  }
}

/** Executor sobre o PGlite (memória quando `pasta` é omitida). */
export async function executorPglite(pasta?: string): Promise<ExecutorPg> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (pasta) mkdirSync(pasta, { recursive: true })
  const db = pasta ? new PGlite(pasta) : new PGlite()
  return {
    consulta: (sql, params) => db.query(sql, params) as Promise<{ rows: Linha[] }>,
    transacao: (fn) =>
      db.transaction((tx) => fn((sql, params) => tx.query(sql, params) as Promise<{ rows: Linha[] }>)),
  }
}

/** Injeta o executor (testes). Reinicia a preparação do schema. */
export function definirBd(novo: ExecutorPg): void {
  executor = novo
  pronto = null
}

let aCriar: Promise<ExecutorPg> | null = null

async function obterExecutor(): Promise<ExecutorPg> {
  if (executor) return executor
  aCriar ??= (async () => {
    const url = process.env.DATABASE_URL
    const novo = url
      ? executorPostgres(url)
      : await executorPglite(join(process.env.PM_DATA_DIR || join(process.cwd(), '.data'), 'pglite'))
    executor = novo
    return novo
  })()
  return aCriar
}

/** Cria as tabelas (idempotente). */
async function prepararSchema(bd: ExecutorPg): Promise<void> {
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS utilizadores (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      nome TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS sessoes (
      id BIGSERIAL PRIMARY KEY,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      dispositivo TEXT NOT NULL DEFAULT '',
      browser TEXT NOT NULL DEFAULT '',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      visto_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      expira_em TIMESTAMPTZ NOT NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS espacos (
      id BIGSERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      criado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL,
      versao BIGINT NOT NULL DEFAULT 0,
      dados BYTEA,
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      atualizado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS membros (
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      papel TEXT NOT NULL CHECK (papel IN ('dono', 'membro')),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (id_espaco, id_utilizador)
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS convites (
      id BIGSERIAL PRIMARY KEY,
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      criado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      expira_em TIMESTAMPTZ NOT NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS espacos_backups (
      id BIGSERIAL PRIMARY KEY,
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      versao BIGINT NOT NULL,
      dados BYTEA NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  // Papel da conta na app (admin/user) e password temporária (dada por um admin).
  await bd.consulta(
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS papel TEXT NOT NULL DEFAULT 'user' CHECK (papel IN ('admin', 'user'))`,
  )
  await bd.consulta(
    'ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS password_temporaria BOOLEAN NOT NULL DEFAULT false',
  )
  // Sistema operativo de cada sessão (detetado pelo user-agent), para /admin.
  await bd.consulta(`ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS sistema TEXT NOT NULL DEFAULT ''`)
  // Sessões antigas: o nome do dispositivo era o sistema detetado, se não foi mudado.
  await bd.consulta(
    `UPDATE sessoes SET sistema = dispositivo
      WHERE sistema = '' AND dispositivo IN ('Android', 'iPhone/iPad', 'Windows', 'Mac', 'Linux')`,
  )
  // Primeiro(s) admin(s): os emails em PM_ADMIN_EMAILS passam a admin ao arrancar.
  const admins = emailsAdmin()
  if (admins.length) {
    await bd.consulta(`UPDATE utilizadores SET papel = 'admin' WHERE email = ANY($1::text[])`, [admins])
  }
  await bd.consulta('CREATE INDEX IF NOT EXISTS sessoes_utilizador ON sessoes (id_utilizador)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS membros_utilizador ON membros (id_utilizador)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS convites_email ON convites (email)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS backups_espaco ON espacos_backups (id_espaco, criado_em)')
}

/** Executor pronto a usar (schema criado). */
export async function bd(): Promise<ExecutorPg> {
  const ex = await obterExecutor()
  pronto ??= prepararSchema(ex).catch((erro) => {
    pronto = null
    throw erro
  })
  await pronto
  return ex
}
