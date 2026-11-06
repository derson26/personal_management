import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { atualizarRecurso, configRecurso, criarRecurso, type ContextoBD } from '../../app/db/repositorio'
import { ERRO_REFORCO_REDUZIR, verificarReforcos } from '../../app/db/regras-plano'

let ctx: ContextoBD
let id: number

beforeEach(async () => {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  const perc = criarRecurso(ctx, configRecurso('percentagens-plano'), {
    mes_ano: '11-2026',
    percentagem_necessidade: 50,
    percentagem_lazer: 30,
    percentagem_poupanca: 20,
  })
  id = Number(perc.id_percentagem_plano)
})

function reforcar(corpo: Record<string, unknown>) {
  verificarReforcos(ctx, id, corpo)
  return atualizarRecurso(ctx, configRecurso('percentagens-plano'), id, corpo)
}

describe('reforços do plano', () => {
  it('acumulam: aumentar é sempre possível', () => {
    reforcar({ reforco_necessidade: 5000, reforco_lazer: 1000 })
    const linha = reforcar({ reforco_necessidade: 8000, reforco_lazer: 1000 })
    expect(linha).toMatchObject({ reforco_necessidade: 8000, reforco_lazer: 1000 })
  })

  it('não deixa reduzir um reforço já feito', () => {
    reforcar({ reforco_necessidade: 5000, reforco_lazer: 1000 })
    expect(() => reforcar({ reforco_necessidade: 4999 })).toThrow(ERRO_REFORCO_REDUZIR)
    expect(() => reforcar({ reforco_lazer: 0 })).toThrow(ERRO_REFORCO_REDUZIR)
  })

  it('não interfere com as outras alterações do plano (percentagens, Poupança)', () => {
    reforcar({ reforco_necessidade: 5000 })
    expect(() =>
      verificarReforcos(ctx, id, { percentagem_necessidade: 40, percentagem_lazer: 40, percentagem_poupanca: 20 }),
    ).not.toThrow()
    expect(() => verificarReforcos(ctx, id, { reforco_poupanca: 0 })).not.toThrow()
  })
})
