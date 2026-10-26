import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { ESPACAMENTO, TABELAS_AUTOINCREMENT, baseParaIds, definirBaseIds } from '../../app/db/ids'
import { configRecurso, criarRecurso, type ContextoBD } from '../../app/db/repositorio'

let SQL: SqlJsStatic

beforeEach(async () => {
  SQL = await initSqlJs()
})

function novaBase(offset: number): ContextoBD {
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  definirBaseIds(criarContextoSqlJs(db), offset)
  db.run('PRAGMA foreign_keys = ON')
  return criarContextoSqlJs(db)
}

function contaBase() {
  return {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome: 'Conta',
    id_conta_mae: null,
  }
}

describe('ids (offset por dispositivo)', () => {
  it('baseParaIds multiplica pelo espaçamento', () => {
    expect(baseParaIds(0)).toBe(0)
    expect(baseParaIds(3)).toBe(3 * ESPACAMENTO)
  })

  it('gera IDs disjuntos em dispositivos com offsets diferentes', () => {
    const a = novaBase(baseParaIds(100))
    const b = novaBase(baseParaIds(500))

    const contaA = criarRecurso(a, configRecurso('contas'), contaBase())
    const contaB = criarRecurso(b, configRecurso('contas'), contaBase())

    expect(contaA.id_conta).toBe(baseParaIds(100) + 1)
    expect(contaB.id_conta).toBe(baseParaIds(500) + 1)
    expect(contaA.id_conta).not.toBe(contaB.id_conta)
  })

  it('também compensa o ID dos eventos (id_evento)', () => {
    const a = novaBase(baseParaIds(7))
    const info = a.executar(
      "INSERT INTO Evento (tipo, recurso, chave, dados) VALUES ('criar', 'contas', '1', '{}')",
    )
    expect(info.ultimoId).toBe(baseParaIds(7) + 1)
  })

  it('cobre todas as tabelas AUTOINCREMENT do schema', () => {
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    const ctx = criarContextoSqlJs(db)
    const tabelas = ctx
      .consultar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql LIKE '%AUTOINCREMENT%'",
      )
      .map((l) => String(l.name))
      .sort()
    expect([...TABELAS_AUTOINCREMENT].sort()).toEqual(tabelas)
  })
})
