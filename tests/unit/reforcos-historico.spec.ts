import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs, { type Database } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { atualizarRecurso, configRecurso, criarRecurso, listarRecurso, type ContextoBD } from '../../app/db/repositorio'
import { atualizarComHistoricoDeReforco, ERRO_REFORCO_NEGATIVO } from '../../app/db/regras-plano'
import { migrarRendimentosParaExtrato } from '../../app/db/migracoes'
import { exigirPlanoAtivoRendimento, ERRO_TIPO_RENDIMENTO } from '../../app/db/regras-operacoes'
import { textoPdf } from '../../app/utils/analise'

let db: Database
let ctx: ContextoBD
let id: number
let idConta: number

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
  const conta = criarRecurso(ctx, configRecurso('contas'), {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    iban_id: 'PT50',
    valor: 0,
    nome: 'Ordem',
  })
  idConta = Number(conta.id_conta)
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  const perc = criarRecurso(ctx, configRecurso('percentagens-plano'), {
    mes_ano: '11-2026',
    sigla_da_moeda: 'EUR',
    percentagem_necessidade: 50,
    percentagem_lazer: 30,
    percentagem_poupanca: 20,
  })
  id = Number(perc.id_percentagem_plano)
})

const config = () => configRecurso('percentagens-plano')
const reforcar = (corpo: Record<string, unknown>, autor = 'Ana') =>
  atualizarComHistoricoDeReforco(ctx, id, corpo, () => atualizarRecurso(ctx, config(), id, corpo), autor)
const historico = () =>
  ctx.consultar('SELECT categoria, valor, reforco_apos, inserido_por FROM Reforco_Plano ORDER BY id_reforco')

describe('histórico dos reforços do plano', () => {
  it('grava uma linha por categoria alterada, com a diferença, o total e o autor', () => {
    reforcar({ reforco_necessidade: 5000, reforco_lazer: 1000 })
    reforcar({ reforco_necessidade: 8000, reforco_lazer: 1000 }, 'Rui')
    reforcar({ reforco_necessidade: 6000 })
    expect(historico()).toEqual([
      { categoria: 'Necessidade', valor: 5000, reforco_apos: 5000, inserido_por: 'Ana' },
      { categoria: 'Lazer', valor: 1000, reforco_apos: 1000, inserido_por: 'Ana' },
      { categoria: 'Necessidade', valor: 3000, reforco_apos: 8000, inserido_por: 'Rui' },
      { categoria: 'Necessidade', valor: -2000, reforco_apos: 6000, inserido_por: 'Ana' },
    ])
  })

  it('não grava nada quando os reforços não mudam (ex.: só percentagens)', () => {
    reforcar({ percentagem_necessidade: 40, percentagem_lazer: 40, percentagem_poupanca: 20 })
    reforcar({ reforco_necessidade: 0, reforco_lazer: 0 })
    expect(historico()).toEqual([])
  })

  it('uma redução recusada não fica no histórico (a transação é desfeita)', () => {
    reforcar({ reforco_necessidade: 5000 })
    criarRecurso(ctx, configRecurso('rendimentos'), {
      mes_ano: '11-2026', id_conta: idConta, moeda: 'Euro', sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario', valor: 10000, descricao: 'Salário',
    })
    criarRecurso(ctx, configRecurso('gastos'), {
      mes_ano: '11-2026', id_conta: idConta, moeda: 'Euro', sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade', subtipo: 'Outros', valor: 9000, descricao: 'Gasto',
    })
    expect(() => reforcar({ reforco_necessidade: 1000 })).toThrow(ERRO_REFORCO_NEGATIVO)
    expect(historico()).toHaveLength(1)
  })

  it('o recurso reforcos-plano lê o histórico e é só de leitura', () => {
    reforcar({ reforco_lazer: 2500 })
    const cfg = configRecurso('reforcos-plano')
    expect(cfg.somenteLeitura).toBe(true)
    expect(listarRecurso(ctx, cfg, { mes_ano: '11-2026' })).toMatchObject([{ categoria: 'Lazer', valor: 2500 }])
  })

  it('apagar o plano apaga o histórico dele', () => {
    reforcar({ reforco_lazer: 2500 })
    const planos = configRecurso('planos')
    for (const c of planos.cascata ?? []) {
      ctx.executar(`DELETE FROM ${c.tabela} WHERE ${c.coluna} = ?`, ['11-2026|EUR'])
    }
    expect(historico()).toEqual([])
  })
})

describe('depósitos e transferências bancárias deixam de ser rendimentos', () => {
  function rendimento(tipo: string, valor: number) {
    db.run(
      `INSERT INTO Rendimento (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_rendimento, valor, descricao, data)
       VALUES ('11-2026', ?, 'Euro', 'EUR', ?, ?, ?, '2026-11-05')`,
      [idConta, tipo, valor, `R ${tipo}`],
    )
  }

  it('a migração passa-os para o extrato (Depósito) sem mexer no saldo', () => {
    rendimento('Salario', 100000)
    rendimento('Deposito', 20000)
    rendimento('Transferência Bancária', 5000)
    const saldo = () => Number(ctx.consultar('SELECT valor FROM Conta WHERE id_conta = ?', [idConta])[0]!.valor)
    expect(saldo()).toBe(125000)

    expect(migrarRendimentosParaExtrato(db)).toBe(true)
    expect(saldo()).toBe(125000)
    expect(ctx.consultar('SELECT tipo_de_rendimento FROM Rendimento')).toEqual([{ tipo_de_rendimento: 'Salario' }])
    const movimentos = ctx.consultar('SELECT tipo_operacao, valor, origem, descricao FROM Movimento ORDER BY valor')
    expect(movimentos).toEqual([
      { tipo_operacao: 'Depósito', valor: 5000, origem: null, descricao: 'R Transferência Bancária' },
      { tipo_operacao: 'Depósito', valor: 20000, origem: null, descricao: 'R Deposito' },
      { tipo_operacao: 'Depósito', valor: 100000, origem: 'Rendimento', descricao: 'R Salario' },
    ])
    // Idempotente.
    expect(migrarRendimentosParaExtrato(db)).toBe(false)
  })

  it('o servidor recusa criar rendimentos desses tipos', () => {
    const corpo = { mes_ano: '11-2026', id_conta: idConta, sigla_da_moeda: 'EUR' }
    expect(() => exigirPlanoAtivoRendimento(ctx, { ...corpo, tipo_de_rendimento: 'Deposito' }, null)).toThrow(ERRO_TIPO_RENDIMENTO)
    expect(() => exigirPlanoAtivoRendimento(ctx, { ...corpo, tipo_de_rendimento: 'Transferência Bancária' }, null)).toThrow(
      ERRO_TIPO_RENDIMENTO,
    )
    expect(() => exigirPlanoAtivoRendimento(ctx, { ...corpo, tipo_de_rendimento: 'Salario' }, null)).not.toThrow()
  })
})

describe('transações dentro de transações', () => {
  it('a interior desfeita não desfaz a exterior', () => {
    ctx.transacao(() => {
      ctx.executar("UPDATE Conta SET nome = 'A'")
      expect(() =>
        ctx.transacao(() => {
          ctx.executar("UPDATE Conta SET nome = 'B'")
          throw new Error('falha')
        }),
      ).toThrow('falha')
    })
    expect(ctx.consultar('SELECT nome FROM Conta')[0]!.nome).toBe('A')
  })
})

describe('texto no PDF', () => {
  it('troca caracteres que a fonte não codifica e os espaços especiais', () => {
    expect(textoPdf('1 000,00 € ↪ ok')).toBe('1 000,00 € ? ok')
  })
})
