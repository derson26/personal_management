import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso, type ContextoBD } from '../../app/db/repositorio'
import {
  ERRO_OPERACAO_SEM_PLANO,
  ERRO_RENDIMENTO_SEM_PLANO,
  exigirPlanoAtivoData,
  exigirPlanoAtivoRendimento,
  mesAnoDaData,
} from '../../app/db/regras-operacoes'

let ctx: ContextoBD

beforeEach(async () => {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  ctx = criarContextoSqlJs(db)
})

const plano = (mesAno: string) =>
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: mesAno, moeda: 'Euro', sigla_da_moeda: 'EUR' })

describe('o plano Ativo controla rendimentos, movimentos e transferências', () => {
  it('converte a data no mês do plano', () => {
    expect(mesAnoDaData('2026-11-09')).toBe('11-2026')
  })

  it('sem plano, recusa tudo', () => {
    expect(() => exigirPlanoAtivoRendimento(ctx, { mes_ano: '11-2026' }, null)).toThrow(ERRO_RENDIMENTO_SEM_PLANO)
    expect(() => exigirPlanoAtivoData(ctx, '2026-11-09')).toThrow(ERRO_OPERACAO_SEM_PLANO)
    expect(() => exigirPlanoAtivoData(ctx, undefined)).toThrow(ERRO_OPERACAO_SEM_PLANO)
  })

  it('aceita só no plano Ativo (o anterior passa a Anterior)', () => {
    plano('10-2026')
    expect(() => exigirPlanoAtivoData(ctx, '2026-10-01')).not.toThrow()
    plano('11-2026')
    expect(() => exigirPlanoAtivoData(ctx, '2026-10-31')).toThrow(ERRO_OPERACAO_SEM_PLANO)
    expect(() => exigirPlanoAtivoData(ctx, '2026-11-30')).not.toThrow()
    expect(() => exigirPlanoAtivoRendimento(ctx, { mes_ano: '10-2026' }, null)).toThrow(ERRO_RENDIMENTO_SEM_PLANO)
    // Ao atualizar sem mudar o mês, usa o mês do rendimento atual.
    expect(() => exigirPlanoAtivoRendimento(ctx, { descricao: 'x' }, { mes_ano: '11-2026' })).not.toThrow()
  })
})
