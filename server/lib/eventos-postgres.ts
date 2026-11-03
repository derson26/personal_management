/**
 * Armazenamento dos eventos de sincronização (cifrados) no Postgres.
 *
 * Usado quando `DATABASE_URL` está definida. Ao contrário do disco do servidor
 * (`.data/`, apagado em cada deploy no Render free), o Postgres persiste: o
 * `epoch` mantém-se e os clientes deixam de ter de reenviar todo o histórico
 * depois de cada deploy.
 *
 * Recebe um executor (consultas + transações) para ser testável com o PGlite.
 */
import { randomBytes } from 'node:crypto'
import { ErroConexao } from './dispositivo'
import type { ArmazenamentoEventos, EventoServidor, PaginaEventos, QuotaSala } from '../utils/eventos'

export type Consulta = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>
export type ExecutorPg = {
  consulta: Consulta
  transacao<T>(fn: (consulta: Consulta) => Promise<T>): Promise<T>
}

export function criarArmazenamentoEventosPg(executor: ExecutorPg, quota?: QuotaSala): ArmazenamentoEventos {
  let pronto: Promise<string> | null = null

  /** Cria as tabelas (idempotente) e devolve o epoch (gerado uma única vez). */
  function preparar(): Promise<string> {
    pronto ??= (async () => {
      await executor.consulta(`
        CREATE TABLE IF NOT EXISTS sync_eventos (
          sala TEXT NOT NULL,
          id_evento BIGINT NOT NULL,
          seq BIGINT NOT NULL,
          payload TEXT NOT NULL,
          PRIMARY KEY (sala, id_evento)
        )`)
      await executor.consulta('CREATE INDEX IF NOT EXISTS sync_eventos_sala_seq ON sync_eventos (sala, seq)')
      await executor.consulta('CREATE TABLE IF NOT EXISTS sync_epoch (id INT PRIMARY KEY, epoch TEXT NOT NULL)')
      await executor.consulta('INSERT INTO sync_epoch (id, epoch) VALUES (1, $1) ON CONFLICT (id) DO NOTHING', [
        randomBytes(16).toString('hex'),
      ])
      const { rows } = await executor.consulta('SELECT epoch FROM sync_epoch WHERE id = 1')
      return String(rows[0]!.epoch)
    })().catch((erro) => {
      pronto = null // tenta de novo no próximo pedido
      throw erro
    })
    return pronto
  }

  async function epoch(): Promise<string> {
    return preparar()
  }

  async function guardar(sala: string, eventos: EventoServidor[]): Promise<void> {
    await preparar()
    // Sem duplicados dentro do lote (o primeiro ganha, como no ficheiro).
    const porId = new Map<number, string>()
    for (const e of eventos) if (!porId.has(e.id_evento)) porId.set(e.id_evento, e.payload)
    if (!porId.size) return

    await executor.transacao(async (consulta) => {
      // Serializa as escritas por sala (o `seq` tem de ser monotónico e sem buracos).
      await consulta('SELECT pg_advisory_xact_lock(hashtext($1))', [sala])
      const { rows: existentes } = await consulta(
        'SELECT id_evento FROM sync_eventos WHERE sala = $1 AND id_evento = ANY($2::bigint[])',
        [sala, [...porId.keys()]],
      )
      for (const linha of existentes) porId.delete(Number(linha.id_evento))
      if (!porId.size) return

      const novos = [...porId.entries()]
      const { rows } = await consulta(
        'SELECT COUNT(*) AS total, COALESCE(SUM(LENGTH(payload)), 0) AS bytes, COALESCE(MAX(seq), 0) AS seq FROM sync_eventos WHERE sala = $1',
        [sala],
      )
      const total = Number(rows[0]!.total)
      const bytes = Number(rows[0]!.bytes)
      const seq = Number(rows[0]!.seq)
      if (quota) {
        const bytesNovos = novos.reduce((soma, [, payload]) => soma + payload.length, 0)
        if (total + novos.length > quota.eventos || bytes + bytesNovos > quota.bytes) {
          throw new ErroConexao(413, 'O grupo atingiu o limite de armazenamento da sincronização.')
        }
      }
      await consulta(
        `INSERT INTO sync_eventos (sala, id_evento, seq, payload)
         SELECT $1, n.id, $2::bigint + n.ordem, n.payload
         FROM unnest($3::bigint[], $4::text[]) WITH ORDINALITY AS n(id, payload, ordem)`,
        [sala, seq, novos.map(([id]) => id), novos.map(([, payload]) => payload)],
      )
    })
  }

  async function listarDesde(sala: string, desde: number, maximo: number): Promise<PaginaEventos> {
    await preparar()
    const { rows } = await executor.consulta(
      'SELECT id_evento, seq, payload FROM sync_eventos WHERE sala = $1 AND seq > $2 ORDER BY seq LIMIT $3',
      [sala, desde, maximo + 1],
    )
    const eventos = rows.slice(0, maximo).map((linha) => ({
      id_evento: Number(linha.id_evento),
      seq: Number(linha.seq),
      payload: String(linha.payload),
    }))
    if (rows.length > maximo) return { eventos, versao: eventos[eventos.length - 1]!.seq!, mais: true }
    const { rows: max } = await executor.consulta(
      'SELECT COALESCE(MAX(seq), 0) AS seq FROM sync_eventos WHERE sala = $1',
      [sala],
    )
    return { eventos, versao: Math.max(Number(max[0]!.seq), desde), mais: false }
  }

  return { epoch, guardar, listarDesde }
}
