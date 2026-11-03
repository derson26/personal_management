import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { criarArmazenamentoEventosPg, type ExecutorPg } from '../../server/lib/eventos-postgres'

/** Executor sobre o PGlite (Postgres real em WASM), igual ao do Pool do `pg`. */
function executor(db: PGlite): ExecutorPg {
  return {
    consulta: (sql, params) => db.query(sql, params) as Promise<{ rows: Record<string, unknown>[] }>,
    transacao: (fn) =>
      db.transaction((tx) => fn((sql, params) => tx.query(sql, params) as Promise<{ rows: Record<string, unknown>[] }>)),
  }
}

// Cada teste arranca um Postgres em WASM (PGlite): com a suite toda em paralelo
// demora mais do que os 5 s por omissão.
describe('armazenamento de eventos no Postgres', { timeout: 30_000 }, () => {
  it('atribui seq monotónico, faz dedup por id_evento e separa salas', async () => {
    const arm = criarArmazenamentoEventosPg(executor(new PGlite()))
    await arm.guardar('S', [
      { id_evento: 10, payload: 'a' },
      { id_evento: 20, payload: 'b' },
      { id_evento: 10, payload: 'duplicado no lote' },
    ])
    await arm.guardar('S', [
      { id_evento: 20, payload: 'reenviado' },
      { id_evento: 30, payload: 'c' },
    ])
    await arm.guardar('OUTRA', [{ id_evento: 10, payload: 'x' }])

    const pagina = await arm.listarDesde('S', 0, 100)
    expect(pagina.eventos).toEqual([
      { id_evento: 10, seq: 1, payload: 'a' },
      { id_evento: 20, seq: 2, payload: 'b' },
      { id_evento: 30, seq: 3, payload: 'c' },
    ])
    expect(pagina).toMatchObject({ versao: 3, mais: false })
    expect((await arm.listarDesde('OUTRA', 0, 100)).eventos).toHaveLength(1)
  })

  it('pagina a resposta', async () => {
    const arm = criarArmazenamentoEventosPg(executor(new PGlite()))
    await arm.guardar('S', Array.from({ length: 5 }, (_, i) => ({ id_evento: i + 1, payload: 'p' })))
    const p1 = await arm.listarDesde('S', 0, 2)
    expect(p1.eventos.map((e) => e.seq)).toEqual([1, 2])
    expect(p1).toMatchObject({ versao: 2, mais: true })
    const p3 = await arm.listarDesde('S', 4, 2)
    expect(p3).toMatchObject({ versao: 5, mais: false })
    expect(await arm.listarDesde('S', 9, 2)).toMatchObject({ eventos: [], versao: 9, mais: false })
  })

  it('aplica a quota sem gravar o lote recusado', async () => {
    const arm = criarArmazenamentoEventosPg(executor(new PGlite()), { eventos: 3, bytes: 1000 })
    await arm.guardar('S', [
      { id_evento: 1, payload: 'a' },
      { id_evento: 2, payload: 'b' },
    ])
    await expect(
      arm.guardar('S', [
        { id_evento: 3, payload: 'c' },
        { id_evento: 4, payload: 'd' },
      ]),
    ).rejects.toMatchObject({ statusCode: 413 })
    expect((await arm.listarDesde('S', 0, 100)).eventos).toHaveLength(2)
  })

  it('mantém o mesmo epoch entre reinícios (os clientes não reenviam tudo)', async () => {
    const db = new PGlite()
    const primeiro = await criarArmazenamentoEventosPg(executor(db)).epoch()
    const depoisDoDeploy = await criarArmazenamentoEventosPg(executor(db)).epoch()
    expect(primeiro).toMatch(/^[0-9a-f]{32}$/)
    expect(depoisDoDeploy).toBe(primeiro)
  })
})
