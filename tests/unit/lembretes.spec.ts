import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs, { type Database } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { atualizarRecurso, configRecurso, criarRecurso, removerRecurso, type ContextoBD } from '../../app/db/repositorio'
import { garantirSchemaSync } from '../../app/db/migracoes'
import {
  ERRO_LEMBRETE_DATA,
  ERRO_LEMBRETE_PLANO,
  normalizarLembrete,
  somarMeses,
  transferirLembretes,
} from '../../app/db/lembretes'

let db: Database
let ctx: ContextoBD

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
})

const plano = (mes: string, sigla = 'EUR') =>
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: mes, moeda: sigla === 'EUR' ? 'Euro' : 'Dólar', sigla_da_moeda: sigla })

const lembrete = (mes: string, data: string, descricao: string, sigla = 'EUR') => {
  const corpo: Record<string, unknown> = {
    mes_ano: mes,
    moeda: 'x',
    sigla_da_moeda: sigla,
    tipo_de_gasto: 'Necessidade',
    subtipo: 'Habitação',
    valor: 50000,
    descricao,
    data,
  }
  normalizarLembrete(ctx, corpo, null)
  return criarRecurso(ctx, configRecurso('lembretes-gasto'), corpo)
}

const doPlano = (mes: string, sigla = 'EUR') =>
  ctx.consultar('SELECT descricao, data FROM Lembrete_Gasto WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY data', [mes, sigla])

describe('lembretes de gastos', () => {
  it('somarMeses mantém o dia e limita-o ao fim do mês', () => {
    expect(somarMeses('2026-11-05', 1)).toBe('2026-12-05')
    expect(somarMeses('2026-12-20', 1)).toBe('2027-01-20')
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28')
    expect(somarMeses('2026-11-30', 3)).toBe('2027-02-28')
  })

  it('valida o plano e a data e usa a moeda do plano', () => {
    plano('11-2026')
    expect(() => lembrete('12-2026', '2026-12-01', 'Renda')).toThrow(ERRO_LEMBRETE_PLANO)
    expect(() => lembrete('11-2026', '', 'Renda')).toThrow(ERRO_LEMBRETE_DATA)
    expect(lembrete('11-2026', '2026-11-08', 'Renda').moeda).toBe('Euro')
  })

  it('copia os lembretes do plano anterior da mesma moeda para o plano novo', () => {
    plano('10-2026')
    plano('11-2026')
    plano('11-2026', 'USD')
    lembrete('10-2026', '2026-10-01', 'Antigo')
    lembrete('11-2026', '2026-11-08', 'Renda')
    lembrete('11-2026', '2026-11-30', 'Internet')
    lembrete('11-2026', '2026-11-15', 'Ginásio', 'USD')

    plano('02-2027')
    expect(transferirLembretes(ctx, '02-2027|EUR', 'Ana')).toBe(2)
    expect(doPlano('02-2027')).toEqual([
      { descricao: 'Renda', data: '2027-02-08' },
      { descricao: 'Internet', data: '2027-02-28' },
    ])
    // O plano anterior fica com os seus (é uma cópia) e as outras moedas não mudam.
    expect(doPlano('11-2026')).toHaveLength(2)
    expect(doPlano('02-2027', 'USD')).toEqual([])
    // Sem plano anterior, nada a copiar.
    plano('01-2020')
    expect(transferirLembretes(ctx, '01-2020|EUR')).toBe(0)
  })

  it('estado Pago/Não Pago: por omissão Não Pago, valida e não passa para o plano novo', () => {
    plano('11-2026')
    const novo = lembrete('11-2026', '2026-11-08', 'Renda')
    expect(novo.estado).toBe('Não Pago')
    const config = configRecurso('lembretes-gasto')
    expect(atualizarRecurso(ctx, config, novo.id_lembrete as number, { estado: 'Pago' })).toMatchObject({ estado: 'Pago' })
    expect(() => atualizarRecurso(ctx, config, novo.id_lembrete as number, { estado: 'Talvez' })).toThrow()
    plano('12-2026')
    transferirLembretes(ctx, '12-2026|EUR')
    expect(ctx.consultar('SELECT mes_ano, estado FROM Lembrete_Gasto ORDER BY id_lembrete')).toEqual([
      { mes_ano: '11-2026', estado: 'Pago' },
      { mes_ano: '12-2026', estado: 'Não Pago' },
    ])
  })

  it('a migração acrescenta o estado aos lembretes antigos (idempotente)', () => {
    plano('11-2026')
    lembrete('11-2026', '2026-11-08', 'Renda')
    db.run('ALTER TABLE Lembrete_Gasto DROP COLUMN estado')
    garantirSchemaSync(db, SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL)
    expect(ctx.consultar('SELECT descricao, estado FROM Lembrete_Gasto')).toEqual([{ descricao: 'Renda', estado: 'Não Pago' }])
  })

  it('apagar o plano apaga os seus lembretes', () => {
    plano('11-2026')
    lembrete('11-2026', '2026-11-08', 'Renda')
    removerRecurso(ctx, configRecurso('planos'), '11-2026|EUR')
    expect(doPlano('11-2026')).toEqual([])
  })
})
