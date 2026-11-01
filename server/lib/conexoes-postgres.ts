/**
 * Implementação Postgres do armazenamento de dispositivos/emparelhamentos.
 * Usada quando `DATABASE_URL` está definida (produção, ex.: Neon).
 */
import { Pool } from 'pg'
import { gerarCodigo } from '../utils/codigo'
import type { Dispositivo, MetaDispositivo } from '../utils/conexoes'

let pool: Pool | null = null
let schemaPronto: Promise<void> | null = null

function obterPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
    })
  }
  return pool
}

function garantirSchema(): Promise<void> {
  if (!schemaPronto) {
    schemaPronto = obterPool()
      .query(
        `CREATE TABLE IF NOT EXISTS dispositivos (
           id TEXT PRIMARY KEY,
           nome TEXT NOT NULL,
           criado_em TIMESTAMPTZ NOT NULL,
           visto_em TIMESTAMPTZ,
           browser TEXT,
           ip TEXT,
           pais TEXT,
           chave_publica TEXT,
           chave_sync_cifrada TEXT
         );
         ALTER TABLE dispositivos ADD COLUMN IF NOT EXISTS chave_publica TEXT;
         ALTER TABLE dispositivos ADD COLUMN IF NOT EXISTS chave_sync_cifrada TEXT;
         CREATE TABLE IF NOT EXISTS emparelhamentos (
           a TEXT NOT NULL,
           b TEXT NOT NULL,
           criado_em TIMESTAMPTZ NOT NULL,
           PRIMARY KEY (a, b)
         );`,
      )
      .then(() => undefined)
  }
  return schemaPronto
}

function iso(valor: unknown): string | undefined {
  if (valor instanceof Date) return valor.toISOString()
  if (typeof valor === 'string') return valor
  return undefined
}

function linhaParaDispositivo(linha: Record<string, unknown>): Dispositivo {
  return {
    id: String(linha.id),
    nome: String(linha.nome),
    criado_em: iso(linha.criado_em) ?? '',
    visto_em: iso(linha.visto_em),
    browser: (linha.browser as string | null) ?? undefined,
    ip: (linha.ip as string | null) ?? undefined,
    pais: (linha.pais as string | null) ?? undefined,
    chave_publica: (linha.chave_publica as string | null) ?? undefined,
    chave_sync_cifrada: (linha.chave_sync_cifrada as string | null) ?? undefined,
  }
}

export async function registarDispositivo(
  nome: string,
  meta: MetaDispositivo,
  id?: string,
): Promise<Dispositivo> {
  await garantirSchema()

  // Idempotente: se o browser re-regista com um ID já conhecido (ex.: após o
  // servidor perder estado), devolve o registo existente em vez de criar outro.
  if (id) {
    const existente = await obterDispositivo(id)
    if (existente) return existente
  }

  let novoId = id
  if (!novoId) {
    for (;;) {
      novoId = gerarCodigo()
      const { rowCount } = await obterPool().query('SELECT 1 FROM dispositivos WHERE id = $1', [novoId])
      if ((rowCount ?? 0) === 0) break
    }
  }

  const criadoEm = new Date()
  await obterPool().query(
    'INSERT INTO dispositivos (id, nome, criado_em, browser, ip, pais) VALUES ($1,$2,$3,$4,$5,$6)',
    [novoId, nome || 'Dispositivo', criadoEm, meta.browser ?? null, meta.ip ?? null, meta.pais ?? null],
  )
  return {
    id: novoId,
    nome: nome || 'Dispositivo',
    criado_em: criadoEm.toISOString(),
    browser: meta.browser,
    ip: meta.ip,
    pais: meta.pais,
  }
}

export async function obterDispositivo(id: string): Promise<Dispositivo | null> {
  await garantirSchema()
  const { rows } = await obterPool().query('SELECT * FROM dispositivos WHERE id = $1', [id])
  return rows[0] ? linhaParaDispositivo(rows[0]) : null
}

export async function marcarPresenca(id: string, meta: MetaDispositivo): Promise<void> {
  await garantirSchema()
  await obterPool().query(
    `UPDATE dispositivos
        SET visto_em = now(),
            browser = COALESCE($2, browser),
            ip = COALESCE($3, ip),
            pais = COALESCE($4, pais)
      WHERE id = $1`,
    [id, meta.browser ?? null, meta.ip ?? null, meta.pais ?? null],
  )
}

export async function guardarNome(id: string, nome: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET nome = $1 WHERE id = $2',
    [nome.trim() || 'Dispositivo', id],
  )
  if ((rowCount ?? 0) === 0) throw new Error('Dispositivo não encontrado.')
}

export async function definirChavePublica(id: string, chavePublica: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET chave_publica = $1 WHERE id = $2',
    [chavePublica, id],
  )
  if ((rowCount ?? 0) === 0) throw new Error('Dispositivo não encontrado.')
}

export async function definirChaveSyncCifrada(para: string, chave: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET chave_sync_cifrada = $1 WHERE id = $2',
    [chave, para],
  )
  if ((rowCount ?? 0) === 0) throw new Error('Dispositivo não encontrado.')
}

export async function obterPares(id: string): Promise<Dispositivo[]> {
  await garantirSchema()
  const { rows } = await obterPool().query(
    `SELECT d.* FROM dispositivos d
      WHERE d.id IN (
        SELECT CASE WHEN e.a = $1 THEN e.b ELSE e.a END
        FROM emparelhamentos e
        WHERE e.a = $1 OR e.b = $1
      )`,
    [id],
  )
  return rows.map(linhaParaDispositivo)
}

export async function desemparelhar(id: string, codigo: string): Promise<void> {
  await garantirSchema()
  await obterPool().query(
    'DELETE FROM emparelhamentos WHERE (a = $1 AND b = $2) OR (a = $2 AND b = $1)',
    [id, codigo],
  )
}

export async function estaoEmparelhados(a: string, b: string): Promise<boolean> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'SELECT 1 FROM emparelhamentos WHERE (a = $1 AND b = $2) OR (a = $2 AND b = $1)',
    [a, b],
  )
  return (rowCount ?? 0) > 0
}

/** Devolve os IDs do componente conexo que contém `id` (o grupo do dispositivo). */
async function obterComponente(id: string): Promise<string[]> {
  await garantirSchema()
  const { rows } = await obterPool().query(
    `WITH RECURSIVE componente(id) AS (
       SELECT $1::text
       UNION
       SELECT CASE WHEN e.a = c.id THEN e.b ELSE e.a END
       FROM emparelhamentos e
       JOIN componente c ON e.a = c.id OR e.b = c.id
     )
     SELECT id FROM componente`,
    [id],
  )
  return rows.map((linha) => String(linha.id))
}

export async function emparelhar(id: string, codigo: string): Promise<Dispositivo> {
  if (id === codigo) throw new Error('Não podes emparelhar um dispositivo consigo próprio.')
  await garantirSchema()
  const par = await obterDispositivo(codigo)
  if (!par) throw new Error('Código não encontrado.')

  // Emparelhamento transitivo: liga os dois grupos (componentes conexos) num
  // clique — emparelhar com um membro liga automaticamente a todos os demais.
  const componente1 = await obterComponente(id)
  const componente2 = await obterComponente(codigo)

  for (const a of componente1) {
    for (const b of componente2) {
      if (a === b) continue
      const [x, y] = a < b ? [a, b] : [b, a]
      await obterPool().query(
        'INSERT INTO emparelhamentos (a, b, criado_em) VALUES ($1, $2, now()) ON CONFLICT (a, b) DO NOTHING',
        [x, y],
      )
    }
  }
  return par
}

/**
 * Código de partilha do grupo (chave da BD central): o dispositivo mais antigo
 * do componente conexo de emparelhamentos que contém `id` (estável, já que um
 * dispositivo novo é sempre mais recente).
 */
export async function obterCodigoGrupo(id: string): Promise<string> {
  await garantirSchema()
  const { rows } = await obterPool().query(
    `WITH RECURSIVE componente(id) AS (
       SELECT $1::text
       UNION
       SELECT CASE WHEN e.a = c.id THEN e.b ELSE e.a END
       FROM emparelhamentos e
       JOIN componente c ON e.a = c.id OR e.b = c.id
     )
     SELECT id FROM dispositivos
     WHERE id IN (SELECT id FROM componente)
     ORDER BY criado_em ASC, id ASC
     LIMIT 1`,
    [id],
  )
  return rows[0] ? String(rows[0].id) : id
}
