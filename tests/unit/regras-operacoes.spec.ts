import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso, type ContextoBD, type Linha } from '../../app/db/repositorio'
import { transferencia } from '../../app/db/operacoes'
import { transferenciasPoupancaPorMes } from '../../app/utils/plano'
import type { Conta, Movimento } from '../../app/types/dominio'
import {
  ERRO_DATA_FUTURA,
  ERRO_OPERACAO_SEM_PLANO,
  ERRO_POUPANCA_MOEDA,
  exigirMaeNaMesmaMoeda,
  ERRO_RENDIMENTO_SEM_PLANO,
  exigirDataNaoFutura,
  exigirPlanoAtivo,
  hojeMaisAdiantado,
  exigirPlanoAtivoRendimento,
  mesAnoDaData,
  movimentoPrecisaDePlano,
  ERRO_MOEDA_ACAO,
  ERRO_TAXA_CAMBIO_ACAO,
  normalizarMoedaPosicao,
  transferenciaPrecisaDePlano,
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

const conta = (sigla = 'EUR') =>
  Number(
    criarRecurso(ctx, configRecurso('contas'), {
      moeda: sigla === 'EUR' ? 'Euro' : 'Dólar dos Estados Unidos',
      sigla_da_moeda: sigla,
      tipo_de_conta: 'Ordem',
      iban_id: `PT-${sigla}`,
      valor: 0,
      nome: sigla,
    }).id_conta,
  )

describe('o plano Ativo controla rendimentos, movimentos e transferências', () => {
  it('converte a data no mês do plano', () => {
    expect(mesAnoDaData('2026-11-09')).toBe('11-2026')
  })

  it('sem plano, recusa tudo', () => {
    const eur = conta()
    expect(() => exigirPlanoAtivoRendimento(ctx, { mes_ano: '11-2026', id_conta: eur }, null)).toThrow(
      ERRO_RENDIMENTO_SEM_PLANO,
    )
    expect(() => exigirPlanoAtivo(ctx, eur)).toThrow(ERRO_OPERACAO_SEM_PLANO)
  })

  it('movimentos e transferências contam para o plano Ativo, seja qual for a data', () => {
    const eur = conta()
    plano('11-2026')
    expect(exigirPlanoAtivo(ctx, eur)).toBe('11-2026')
    // Plano de dezembro criado ainda em novembro: passa a ser o Ativo.
    plano('12-2026')
    expect(exigirPlanoAtivo(ctx, eur)).toBe('12-2026')
    // Rendimentos continuam só no plano Ativo.
    expect(() => exigirPlanoAtivoRendimento(ctx, { mes_ano: '11-2026', id_conta: eur }, null)).toThrow(
      ERRO_RENDIMENTO_SEM_PLANO,
    )
    // Ao atualizar sem mudar o mês nem a conta, usa os do rendimento atual.
    expect(() =>
      exigirPlanoAtivoRendimento(ctx, { descricao: 'x' }, { mes_ano: '12-2026', id_conta: eur }),
    ).not.toThrow()
  })

  it('um plano por mês e por moeda: cada moeda tem o seu plano Ativo', () => {
    const eur = conta()
    const usd = conta('USD')
    plano('11-2026')
    // Conta em USD sem plano em USD: recusado, mesmo havendo plano em EUR.
    expect(() => exigirPlanoAtivo(ctx, usd)).toThrow(ERRO_OPERACAO_SEM_PLANO)
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Dólar', sigla_da_moeda: 'USD' })
    expect(exigirPlanoAtivo(ctx, usd)).toBe('11-2026')
    expect(exigirPlanoAtivo(ctx, eur)).toBe('11-2026')
    // Um plano novo em EUR não mexe no plano Ativo em USD.
    plano('12-2026')
    const estados = ctx.consultar('SELECT id_plano, estado FROM Plano ORDER BY id_plano')
    expect(estados).toEqual([
      { id_plano: '11-2026|EUR', estado: 'Anterior' },
      { id_plano: '11-2026|USD', estado: 'Ativo' },
      { id_plano: '12-2026|EUR', estado: 'Ativo' },
    ])
    // A moeda do rendimento tem de ser a da conta.
    expect(() =>
      exigirPlanoAtivoRendimento(ctx, { mes_ano: '11-2026', id_conta: usd, sigla_da_moeda: 'EUR' }, null),
    ).toThrow('A moeda tem de ser a da conta escolhida.')
  })
})

describe('transferências: só as que já aconteceram', () => {
  const agora = new Date('2026-11-27T08:55:00Z')

  it('aceita hoje e datas passadas (ex.: uma transferência esquecida); recusa datas futuras', () => {
    expect(() => exigirDataNaoFutura('2026-11-27', agora)).not.toThrow()
    expect(() => exigirDataNaoFutura('2026-09-03', agora)).not.toThrow()
    expect(() => exigirDataNaoFutura('2026-11-29', agora)).toThrow(ERRO_DATA_FUTURA)
    expect(() => exigirDataNaoFutura('2027-01-01', agora)).toThrow(ERRO_DATA_FUTURA)
  })

  it('o servidor não sabe o fuso: só recusa o que é futuro em qualquer fuso (UTC+14)', () => {
    // 23:30 UTC de 27/11 já é 28/11 em fusos adiantados.
    const noite = new Date('2026-11-27T23:30:00Z')
    expect(hojeMaisAdiantado(noite)).toBe('2026-11-28')
    expect(() => exigirDataNaoFutura('2026-11-28', noite)).not.toThrow()
  })
})

describe('transferência feita em novembro com o plano de dezembro já criado', () => {
  it('conta para o plano Ativo (dezembro), não para o mês da data', () => {
    const ordem = Number(
      criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'LU1', valor: 100000, nome: 'BGL',
      }).id_conta,
    )
    const poupanca = Number(
      criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal',
        id_conta_mae: ordem, iban_id: 'LU2', valor: 0, nome: 'BGL Savings',
      }).id_conta,
    )
    plano('11-2026')
    plano('12-2026')
    transferencia(ctx, { id_conta_origem: ordem, id_conta_destino: poupanca, data: '2026-11-27', valor: 60000 })

    const movimentos = ctx.consultar('SELECT * FROM Movimento WHERE id_transferencia IS NOT NULL') as Movimento[]
    expect(movimentos.map((m) => m.mes_plano)).toEqual(['12-2026', '12-2026'])
    const contas = ctx.consultar('SELECT id_conta, tipo_de_conta, sigla_da_moeda FROM Conta') as Conta[]
    expect(transferenciasPoupancaPorMes(movimentos, contas)).toEqual({
      '12-2026|EUR': { transferido: 60000, reforco: 0 },
    })
  })
})

describe('o que não precisa de plano', () => {
  it('depósitos e acertos não precisam; os outros movimentos sim', () => {
    expect(movimentoPrecisaDePlano('Depósito')).toBe(false)
    expect(movimentoPrecisaDePlano('Acerto')).toBe(false)
    expect(movimentoPrecisaDePlano('Levantamento')).toBe(true)
  })

  it('transferências entre contas à Ordem não precisam; com Poupança sim', () => {
    const conta = (tipo: string, extra: Record<string, unknown> = {}) =>
      criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: tipo,
        iban_id: `PT${Math.random()}`,
        valor: 0,
        nome: tipo,
        ...extra,
      })
    const a = conta('Ordem')
    const b = conta('Ordem')
    const p = conta('Poupança', { subtipo_de_conta: 'Poupança Normal', id_conta_mae: a.id_conta })
    expect(transferenciaPrecisaDePlano(ctx, { id_conta_origem: a.id_conta, id_conta_destino: b.id_conta })).toBe(false)
    expect(transferenciaPrecisaDePlano(ctx, { id_conta_origem: a.id_conta, id_conta_destino: p.id_conta })).toBe(true)
    expect(transferenciaPrecisaDePlano(ctx, { id_conta_origem: p.id_conta, id_conta_destino: a.id_conta })).toBe(true)
  })

  it('transferências entre contas à Ordem e carteiras físicas não precisam de plano', () => {
    const conta = (tipo: string) =>
      criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: tipo,
        iban_id: 'x',
        nome: tipo,
      })
    const ordem = conta('Ordem')
    const bolso = conta('Carteira')
    const outro = conta('Carteira')
    const corretora = conta('Investimento')
    const precisa = (o: Linha, d: Linha) =>
      transferenciaPrecisaDePlano(ctx, { id_conta_origem: o.id_conta, id_conta_destino: d.id_conta })
    expect(precisa(ordem, bolso)).toBe(false)
    expect(precisa(bolso, ordem)).toBe(false)
    expect(precisa(bolso, outro)).toBe(false)
    expect(precisa(bolso, corretora)).toBe(true)
  })
})

describe('conta Poupança ligada a uma conta à Ordem da mesma moeda', () => {
  it('recusa uma conta à Ordem noutra moeda; aceita na mesma moeda', () => {
    const eur = conta()
    const stn = conta('STN')
    const poupanca = (mae: number, sigla: string) => ({
      tipo_de_conta: 'Poupança',
      sigla_da_moeda: sigla,
      id_conta_mae: mae,
    })
    expect(() => exigirMaeNaMesmaMoeda(ctx, poupanca(eur, 'STN'), null)).toThrow(ERRO_POUPANCA_MOEDA)
    expect(() => exigirMaeNaMesmaMoeda(ctx, poupanca(stn, 'STN'), null)).not.toThrow()
    // Contas à Ordem não têm conta mãe: não se aplica.
    expect(() => exigirMaeNaMesmaMoeda(ctx, { tipo_de_conta: 'Ordem', sigla_da_moeda: 'STN' }, null)).not.toThrow()
    // Ao editar, usa os valores atuais quando não vêm no corpo.
    expect(() =>
      exigirMaeNaMesmaMoeda(ctx, { nome: 'x' }, { tipo_de_conta: 'Poupança', sigla_da_moeda: 'STN', id_conta_mae: eur }),
    ).toThrow(ERRO_POUPANCA_MOEDA)
  })
})

describe('moeda das ações (posições)', () => {
  const corretora = () =>
    Number(
      criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Investimento',
        iban_id: 'PT-INV',
        valor: 0,
        nome: 'Corretora',
      }).id_conta,
    )

  it('por omissão grava a moeda da conta, sem taxa', () => {
    const corpo: Record<string, unknown> = { id_conta: corretora(), taxa_cambio: 2 }
    normalizarMoedaPosicao(ctx, corpo, null)
    expect(corpo).toMatchObject({ sigla_da_moeda: 'EUR', taxa_cambio: null })
  })

  it('noutra moeda exige a taxa de câmbio (> 0)', () => {
    const id = corretora()
    expect(() => normalizarMoedaPosicao(ctx, { id_conta: id, sigla_da_moeda: 'USD' }, null)).toThrow(ERRO_TAXA_CAMBIO_ACAO)
    expect(() => normalizarMoedaPosicao(ctx, { id_conta: id, sigla_da_moeda: 'USD', taxa_cambio: 0 }, null)).toThrow(
      ERRO_TAXA_CAMBIO_ACAO,
    )
    expect(() => normalizarMoedaPosicao(ctx, { id_conta: id, sigla_da_moeda: 'dólar' }, null)).toThrow(ERRO_MOEDA_ACAO)
    const corpo: Record<string, unknown> = { id_conta: id, sigla_da_moeda: 'usd', taxa_cambio: '0.92' }
    normalizarMoedaPosicao(ctx, corpo, null)
    expect(corpo).toMatchObject({ sigla_da_moeda: 'USD', taxa_cambio: 0.92 })
    // A taxa fica nos câmbios (1 USD = 0,92 EUR), uma só vez.
    normalizarMoedaPosicao(ctx, { id_conta: id, sigla_da_moeda: 'USD', taxa_cambio: 0.95 }, null)
    expect(ctx.consultar('SELECT sigla_destino, sigla_moeda, valor FROM Taxa_Cambio')).toEqual([
      { sigla_destino: 'USD', sigla_moeda: 'EUR', valor: 0.92 },
    ])
  })

  it('ao editar usa a moeda e a taxa que a ação já tinha', () => {
    const id = corretora()
    const atual = { id_conta: id, sigla_da_moeda: 'USD', taxa_cambio: 0.9 } as Linha
    const corpo: Record<string, unknown> = { quantidade: 3 }
    normalizarMoedaPosicao(ctx, corpo, atual)
    expect(corpo).toMatchObject({ sigla_da_moeda: 'USD', taxa_cambio: 0.9 })
    // Voltar à moeda da conta limpa a taxa.
    const deVolta: Record<string, unknown> = { sigla_da_moeda: 'EUR' }
    normalizarMoedaPosicao(ctx, deVolta, atual)
    expect(deVolta).toMatchObject({ sigla_da_moeda: 'EUR', taxa_cambio: null })
  })
})
