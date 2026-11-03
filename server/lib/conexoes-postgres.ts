/**
 * Implementação Postgres do armazenamento de dispositivos/emparelhamentos.
 * Usada quando `DATABASE_URL` está definida (produção, ex.: Neon).
 */
import { Pool } from 'pg'
import type { ExecutorPg } from './eventos-postgres'
import { ehCodigoValido, gerarCodigo, hashesIguais } from '../utils/codigo'
import {
  ErroConexao,
  VALIDADE_PEDIDO_MS,
  vistaDePar,
  type Dispositivo,
  type DispositivoGuardado,
  type MetaDispositivo,
  type ResultadoToken,
} from './dispositivo'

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

/** Executor (consultas + transações) sobre o mesmo pool, para os eventos de sincronização. */
export function obterExecutorPg(): ExecutorPg {
  return {
    consulta: (sql, params) => obterPool().query(sql, params),
    async transacao(fn) {
      const cliente = await obterPool().connect()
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
         ALTER TABLE dispositivos ADD COLUMN IF NOT EXISTS token_hash TEXT;
         -- Privacidade: o IP deixou de ser guardado; apaga os que existiam.
         UPDATE dispositivos SET ip = NULL WHERE ip IS NOT NULL;
         CREATE TABLE IF NOT EXISTS pedidos_restabelecer (
           de TEXT NOT NULL,
           para TEXT NOT NULL,
           criado_em TIMESTAMPTZ NOT NULL,
           PRIMARY KEY (de, para)
         );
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

/** Linha -> dispositivo público (sem o hash do token nem o IP). */
function linhaParaDispositivo(linha: Record<string, unknown>): Dispositivo {
  return {
    id: String(linha.id),
    nome: String(linha.nome),
    criado_em: iso(linha.criado_em) ?? '',
    visto_em: iso(linha.visto_em),
    browser: (linha.browser as string | null) ?? undefined,
    pais: (linha.pais as string | null) ?? undefined,
    chave_publica: (linha.chave_publica as string | null) ?? undefined,
    chave_sync_cifrada: (linha.chave_sync_cifrada as string | null) ?? undefined,
  }
}

export async function registarDispositivo(
  nome: string,
  meta: MetaDispositivo,
  tokenHash: string,
  id?: string,
): Promise<Dispositivo> {
  await garantirSchema()

  // Idempotente: se o browser re-regista com um ID já conhecido (ex.: após o
  // servidor perder estado), devolve o registo existente em vez de criar outro
  // — desde que apresente o token certo.
  if (id) {
    const { rows } = await obterPool().query('SELECT * FROM dispositivos WHERE id = $1', [id])
    if (rows[0]) {
      const guardado = rows[0].token_hash as string | null
      if (guardado) {
        if (!hashesIguais(guardado, tokenHash)) {
          throw new ErroConexao(403, 'Este código pertence a outro dispositivo.')
        }
      } else {
        // Dispositivo antigo (anterior aos tokens): fica com o primeiro token apresentado.
        await obterPool().query(
          'UPDATE dispositivos SET token_hash = $1 WHERE id = $2 AND token_hash IS NULL',
          [tokenHash, id],
        )
      }
      return linhaParaDispositivo(rows[0])
    }
    if (!ehCodigoValido(id)) throw new ErroConexao(400, 'Código de dispositivo inválido.')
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
    'INSERT INTO dispositivos (id, nome, criado_em, browser, pais, token_hash) VALUES ($1,$2,$3,$4,$5,$6)',
    [novoId, nome || 'Dispositivo', criadoEm, meta.browser ?? null, meta.pais ?? null, tokenHash],
  )
  return {
    id: novoId!,
    nome: nome || 'Dispositivo',
    criado_em: criadoEm.toISOString(),
    browser: meta.browser,
    pais: meta.pais,
  }
}

export async function verificarToken(id: string, tokenHash: string): Promise<ResultadoToken> {
  await garantirSchema()
  const { rows } = await obterPool().query('SELECT token_hash FROM dispositivos WHERE id = $1', [id])
  if (!rows[0]) return 'inexistente'
  const guardado = rows[0].token_hash as string | null
  return guardado && hashesIguais(guardado, tokenHash) ? 'ok' : 'invalido'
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
            pais = COALESCE($3, pais)
      WHERE id = $1`,
    [id, meta.browser ?? null, meta.pais ?? null],
  )
}

export async function guardarNome(id: string, nome: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET nome = $1 WHERE id = $2',
    [nome.trim() || 'Dispositivo', id],
  )
  if ((rowCount ?? 0) === 0) throw new ErroConexao(404, 'Dispositivo não encontrado.')
}

export async function definirChavePublica(id: string, chavePublica: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET chave_publica = $1 WHERE id = $2',
    [chavePublica, id],
  )
  if ((rowCount ?? 0) === 0) throw new ErroConexao(404, 'Dispositivo não encontrado.')
}

export async function definirChaveSyncCifrada(para: string, chave: string): Promise<void> {
  await garantirSchema()
  const { rowCount } = await obterPool().query(
    'UPDATE dispositivos SET chave_sync_cifrada = $1 WHERE id = $2',
    [chave, para],
  )
  if ((rowCount ?? 0) === 0) throw new ErroConexao(404, 'Dispositivo não encontrado.')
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
  return rows.map((linha) => vistaDePar(linhaParaDispositivo(linha) as DispositivoGuardado))
}

export async function desemparelhar(id: string, codigo: string): Promise<void> {
  await garantirSchema()
  await obterPool().query(
    'DELETE FROM emparelhamentos WHERE (a = $1 AND b = $2) OR (a = $2 AND b = $1)',
    [id, codigo],
  )
  await obterPool().query(
    'DELETE FROM pedidos_restabelecer WHERE (de = $1 AND para = $2) OR (de = $2 AND para = $1)',
    [id, codigo],
  )
}

/**
 * Re-emparelhamento após perda de estado: a ligação `id`–`par` só é refeita
 * quando os dois lados a pedem (ver a versão JSON em `server/utils/conexoes.ts`).
 */
export async function restabelecer(id: string, pares: string[]): Promise<void> {
  await garantirSchema()
  const limite = new Date(Date.now() - VALIDADE_PEDIDO_MS)
  await obterPool().query('DELETE FROM pedidos_restabelecer WHERE criado_em < $1', [limite])
  for (const par of new Set(pares)) {
    if (par === id || (await estaoEmparelhados(id, par))) continue
    const { rowCount } = await obterPool().query(
      'DELETE FROM pedidos_restabelecer WHERE de = $1 AND para = $2',
      [par, id],
    )
    if ((rowCount ?? 0) > 0) {
      const [x, y] = id < par ? [id, par] : [par, id]
      await obterPool().query(
        'INSERT INTO emparelhamentos (a, b, criado_em) VALUES ($1, $2, now()) ON CONFLICT (a, b) DO NOTHING',
        [x, y],
      )
    } else {
      await obterPool().query(
        'INSERT INTO pedidos_restabelecer (de, para, criado_em) VALUES ($1, $2, now()) ON CONFLICT (de, para) DO NOTHING',
        [id, par],
      )
    }
  }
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
  if (id === codigo) throw new ErroConexao(400, 'Não podes emparelhar um dispositivo consigo próprio.')
  await garantirSchema()
  const par = await obterDispositivo(codigo)
  if (!par) throw new ErroConexao(404, 'Código não encontrado.')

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
  return vistaDePar(par)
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
