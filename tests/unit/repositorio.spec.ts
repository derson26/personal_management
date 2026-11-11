import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import {
  configRecurso,
  criarRecurso,
  listarRecurso,
  obterRecurso,
  atualizarRecurso,
  removerRecurso,
  ErroRecurso,
  type ContextoBD,
} from '../../app/db/repositorio'

let SQL: SqlJsStatic
let ctx: ContextoBD

beforeEach(async () => {
  SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
})

function contaBase() {
  return {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    iban_id: 'PT50',
    valor: 100000,
    nome: 'Conta Teste',
  }
}

describe('repositório (CRUD genérico sobre sql.js)', () => {
  it('cria e devolve uma conta com id auto-incrementado', () => {
    const criada = criarRecurso(ctx, configRecurso('contas'), contaBase())
    expect(criada.id_conta).toBe(1)
    expect(criada.nome).toBe('Conta Teste')

    const listadas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(listadas).toHaveLength(1)
  })

  it('cria um plano com chave mes_ano e recalcula estados (aposMudanca)', () => {
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '08-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '09-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })

    const planos = listarRecurso(ctx, configRecurso('planos'), {}) as { mes_ano: string; estado: string }[]
    expect(planos.map((p) => [p.mes_ano, p.estado])).toEqual([
      ['10-2026', 'Ativo'],
      ['09-2026', 'Anterior'],
      ['08-2026', 'Arquivado'],
    ])
  })

  it('lista com filtros', () => {
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('contas'), contaBase())

    criarRecurso(ctx, configRecurso('gastos'), {
      mes_ano: '10-2026',
      id_conta: 1,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Habitação',
      valor: 50000,
      descricao: 'Renda',
      data: '2026-10-01',
    })

    const filtradas = listarRecurso(ctx, configRecurso('gastos'), { mes_ano: '10-2026' })
    expect(filtradas).toHaveLength(1)

    const vazias = listarRecurso(ctx, configRecurso('gastos'), { mes_ano: '11-2026' })
    expect(vazias).toHaveLength(0)
  })

  it('atualiza um campo e devolve o registo', () => {
    criarRecurso(ctx, configRecurso('contas'), contaBase())
    const atualizada = atualizarRecurso(ctx, configRecurso('contas'), 1, { nome: 'Renomeada' })
    expect(atualizada.nome).toBe('Renomeada')
  })

  it('remove um plano em cascata (gastos e percentagens)', () => {
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('contas'), contaBase())
    criarRecurso(ctx, configRecurso('percentagens-plano'), {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    criarRecurso(ctx, configRecurso('gastos'), {
      mes_ano: '10-2026',
      id_conta: 1,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Habitação',
      valor: 1000,
      descricao: 'X',
      data: '2026-10-01',
    })

    removerRecurso(ctx, configRecurso('planos'), '10-2026|EUR')

    expect(listarRecurso(ctx, configRecurso('gastos'), {})).toHaveLength(0)
    expect(listarRecurso(ctx, configRecurso('percentagens-plano'), {})).toHaveLength(0)
  })

  it('mapeia erro de desafio duplicado por moeda', () => {
    criarRecurso(ctx, configRecurso('desafios'), {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      percentagem: 10,
      data_fim: '2027-10-24',
    })

    try {
      criarRecurso(ctx, configRecurso('desafios'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        percentagem: 12,
        data_fim: '2027-12-24',
      })
      throw new Error('devia ter falhado')
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroRecurso)
      expect((erro as ErroRecurso).message).toBe('Já existe um desafio nesta moeda.')
    }
  })

  it('propaga "Saldo insuficiente" dos triggers', () => {
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('contas'), { ...contaBase(), valor: 100 })

    try {
      criarRecurso(ctx, configRecurso('gastos'), {
        mes_ano: '10-2026',
        id_conta: 1,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Necessidade',
        subtipo: 'Habitação',
        valor: 99999999,
        descricao: 'X',
        data: '2026-10-01',
      })
      throw new Error('devia ter falhado')
    } catch (erro) {
      expect((erro as ErroRecurso).message).toBe('Saldo insuficiente')
    }
  })

  it('rejeita campo desconhecido e campos obrigatórios em falta', () => {
    expect(() => criarRecurso(ctx, configRecurso('contas'), { ...contaBase(), campo_x: 1 })).toThrow(
      'Campo desconhecido: campo_x',
    )
    expect(() => criarRecurso(ctx, configRecurso('contas'), { nome: 'Só nome' })).toThrow(
      'Campos obrigatórios em falta',
    )
  })

  it('obterRecurso devolve o registo ou 404', () => {
    criarRecurso(ctx, configRecurso('contas'), contaBase())
    expect(obterRecurso(ctx, configRecurso('contas'), 1).nome).toBe('Conta Teste')
    expect(() => obterRecurso(ctx, configRecurso('contas'), 999)).toThrow('Registo não encontrado')
  })
})
