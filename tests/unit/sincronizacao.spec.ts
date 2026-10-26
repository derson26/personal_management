import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { aplicarEventos } from '../../app/db/sincronizacao'
import { configRecurso, criarRecurso, listarRecurso, type ContextoBD } from '../../app/db/repositorio'

let SQL: SqlJsStatic
let ctx: ContextoBD

beforeEach(async () => {
  SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
})

function contaBase(nome = 'Conta Sincronizada') {
  return {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome,
    id_conta_mae: null,
  }
}

describe('sincronização (fusão de eventos)', () => {
  it('aplica um evento "criar" preservando o ID original', () => {
    aplicarEventos(ctx, [
      {
        tipo: 'criar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ id_conta: 5, ...contaBase() }),
      } as never,
    ])

    const contas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(contas).toHaveLength(1)
    expect(contas[0].id_conta).toBe(5)
    expect(contas[0].nome).toBe('Conta Sincronizada')
  })

  it('aplica "atualizar" e "remover"', () => {
    const criada = criarRecurso(ctx, configRecurso('contas'), contaBase('Original'))

    aplicarEventos(ctx, [
      {
        tipo: 'atualizar',
        recurso: 'contas',
        chave: String(criada.id_conta),
        dados: JSON.stringify({ nome: 'Renomeada' }),
      } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('contas'), {})[0].nome).toBe('Renomeada')

    aplicarEventos(ctx, [
      {
        tipo: 'remover',
        recurso: 'contas',
        chave: String(criada.id_conta),
        dados: '{}',
      } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(0)
  })

  it('não regista eventos novos ao aplicar (não entra em loop)', () => {
    aplicarEventos(ctx, [
      {
        tipo: 'criar',
        recurso: 'contas',
        chave: '1',
        dados: JSON.stringify({ id_conta: 1, ...contaBase() }),
      } as never,
    ])

    // A fusão não deve ter criado eventos de sincronização adicionais.
    const eventos = ctx.consultar('SELECT COUNT(*) AS n FROM Evento')
    expect(Number(eventos[0].n)).toBe(0)
  })
})
