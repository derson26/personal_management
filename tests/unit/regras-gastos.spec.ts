import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import {
  atualizarRecurso,
  configRecurso,
  criarRecurso,
  obterRecurso,
  type ContextoBD,
} from '../../app/db/repositorio'
import {
  comRegrasDeGasto,
  ERRO_SEM_DISPONIVEL,
  ERRO_SEM_PERCENTAGENS,
  ERRO_SEM_PLANO_ATIVO,
  ERRO_REFORCO_CATEGORIA,
  ERRO_SEM_FUNDOS_REFORCO,
  ERRO_REFEICAO_ALIMENTACAO,
} from '../../app/db/regras-gastos'

let ctx: ContextoBD
let idConta: number

beforeEach(async () => {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
  const conta = criarRecurso(ctx, configRecurso('contas'), {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    iban_id: 'PT50',
    valor: 100000,
    nome: 'Conta',
  })
  idConta = Number(conta.id_conta)
})

function criarPlano(mesAno: string, percentagens = true, extra: Record<string, unknown> = {}) {
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: mesAno, moeda: 'Euro', sigla_da_moeda: 'EUR' })
  if (percentagens) {
    criarRecurso(ctx, configRecurso('percentagens-plano'), {
      mes_ano: mesAno,
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
      ...extra,
    })
  }
}

function rendimento(mesAno: string, valor: number) {
  criarRecurso(ctx, configRecurso('rendimentos'), {
    mes_ano: mesAno,
    id_conta: idConta,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_rendimento: 'Salario',
    valor,
    descricao: 'Salário',
  })
}

function corpoGasto(mesAno: string, valor: number, tipo = 'Lazer') {
  return {
    mes_ano: mesAno,
    id_conta: idConta,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_gasto: tipo,
    subtipo: 'Outros',
    valor,
    descricao: 'Gasto',
  }
}

function gastar(mesAno: string, valor: number, tipo = 'Lazer') {
  const corpo = corpoGasto(mesAno, valor, tipo)
  return comRegrasDeGasto(ctx, corpo, null, () => criarRecurso(ctx, configRecurso('gastos'), corpo))
}

function numGastos(): number {
  return Number(ctx.consultar('SELECT COUNT(*) AS n FROM Gasto')[0]!.n)
}

describe('regras dos gastos face ao plano', () => {
  it('recusa gastos sem plano ou num plano que não está ativo', () => {
    expect(() => gastar('10-2026', 100)).toThrow(ERRO_SEM_PLANO_ATIVO)
    criarPlano('10-2026')
    rendimento('10-2026', 10000)
    criarPlano('11-2026') // o de outubro passa a Anterior
    expect(() => gastar('10-2026', 100)).toThrow(ERRO_SEM_PLANO_ATIVO)
  })

  it('recusa gastos num plano sem percentagens', () => {
    criarPlano('10-2026', false)
    expect(() => gastar('10-2026', 100)).toThrow(ERRO_SEM_PERCENTAGENS)
  })

  it('com o plano a zero o gasto não passa; depois de reforçar passa', () => {
    criarPlano('10-2026')
    expect(() => gastar('10-2026', 100)).toThrow(ERRO_SEM_DISPONIVEL)
    expect(numGastos()).toBe(0)
    // A conta não foi debitada (a escrita foi desfeita).
    expect(ctx.consultar('SELECT valor FROM Conta')[0]!.valor).toBe(100000)

    const perc = ctx.consultar('SELECT id_percentagem_plano FROM Percentagem_Plano')[0]!
    atualizarRecurso(ctx, configRecurso('percentagens-plano'), perc.id_percentagem_plano, { reforco_lazer: 500 })
    gastar('10-2026', 500)
    expect(numGastos()).toBe(1)
    expect(() => gastar('10-2026', 1)).toThrow(ERRO_SEM_DISPONIVEL)
  })

  it('o gasto usa o disponível da sua categoria (rendimentos + transferido)', () => {
    criarPlano('10-2026')
    rendimento('10-2026', 10000) // N 50 €, L 30 €, P 20 €
    gastar('10-2026', 3000, 'Lazer')
    expect(() => gastar('10-2026', 1, 'Lazer')).toThrow(ERRO_SEM_DISPONIVEL)
    gastar('10-2026', 2000, 'Poupanca')
    gastar('10-2026', 4000, 'Necessidade') // sobram 10 € de Necessidade

    // Plano novo sem rendimentos: recebe os 10 € transferidos (N 5 €, L 3 €, P 2 €).
    criarPlano('11-2026')
    gastar('11-2026', 300, 'Lazer')
    expect(() => gastar('11-2026', 1, 'Lazer')).toThrow(ERRO_SEM_DISPONIVEL)
  })

  it('ao editar, conta o valor antigo do gasto e recusa só o que excede', () => {
    criarPlano('10-2026')
    rendimento('10-2026', 10000) // L 30 €
    const gasto = gastar('10-2026', 1000)
    const config = configRecurso('gastos')
    const editar = (corpo: Record<string, unknown>) =>
      comRegrasDeGasto(ctx, corpo, obterRecurso(ctx, config, gasto.id_gasto), () =>
        atualizarRecurso(ctx, config, gasto.id_gasto, corpo),
      )
    editar({ valor: 3000 })
    expect(() => editar({ valor: 3001 })).toThrow(ERRO_SEM_DISPONIVEL)
    expect(obterRecurso(ctx, config, gasto.id_gasto).valor).toBe(3000)
    editar({ descricao: 'Jantar' })
  })

  describe('reforço adicional aceite no formulário', () => {
    function gastarComReforco(mesAno: string, valor: number, tipo: string, reforco: number) {
      const corpo = corpoGasto(mesAno, valor, tipo)
      return comRegrasDeGasto(ctx, corpo, null, () => criarRecurso(ctx, configRecurso('gastos'), corpo), {
        valor: reforco,
        autor: 'Ana',
      })
    }
    const reforcoNecessidade = () =>
      Number(ctx.consultar('SELECT reforco_necessidade AS r FROM Percentagem_Plano')[0]!.r)

    it('com 10 € disponíveis, um gasto de 20 € passa e reforça 10 € com histórico', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 2000) // N 10 €
      gastarComReforco('10-2026', 2000, 'Necessidade', 1000)
      expect(numGastos()).toBe(1)
      expect(reforcoNecessidade()).toBe(1000)
      const historico = ctx.consultar('SELECT categoria, valor, reforco_apos, inserido_por FROM Reforco_Plano')
      expect(historico).toEqual([{ categoria: 'Necessidade', valor: 1000, reforco_apos: 1000, inserido_por: 'Ana' }])
      expect(() => gastar('10-2026', 1, 'Necessidade')).toThrow(ERRO_SEM_DISPONIVEL)
    })

    it('só reforça a falta, mesmo que o máximo aceite seja maior', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 2000)
      gastarComReforco('10-2026', 1500, 'Necessidade', 5000)
      expect(reforcoNecessidade()).toBe(500)
    })

    it('sem falta não reforça nada', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 2000)
      gastarComReforco('10-2026', 500, 'Necessidade', 1000)
      expect(reforcoNecessidade()).toBe(0)
      expect(ctx.consultar('SELECT * FROM Reforco_Plano')).toEqual([])
    })

    it('recusa (e não grava nada) se faltar mais do que o aceite', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 2000)
      expect(() => gastarComReforco('10-2026', 2000, 'Necessidade', 999)).toThrow(ERRO_SEM_DISPONIVEL)
      expect(numGastos()).toBe(0)
      expect(reforcoNecessidade()).toBe(0)
      expect(ctx.consultar('SELECT * FROM Reforco_Plano')).toEqual([])
    })

    it('sem fundo de maneio (Ordem/carteiras − reforços do plano) recusa e não grava nada', () => {
      // Ordem com 1000 € e 950 € já reforçados: sobram 50 € para reforços.
      criarPlano('10-2026', true, { reforco_necessidade: 95000 })
      // O gasto sai de uma corretora (o saldo dela não conta para os reforços).
      const corretora = criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Investimento',
        iban_id: 'BRK',
        valor: 500000,
        nome: 'Corretora',
      })
      const gastarDaCorretora = (valor: number, reforco: number) => {
        const corpo = { ...corpoGasto('10-2026', valor, 'Necessidade'), id_conta: corretora.id_conta }
        return comRegrasDeGasto(ctx, corpo, null, () => criarRecurso(ctx, configRecurso('gastos'), corpo), {
          valor: reforco,
        })
      }
      expect(() => gastarDaCorretora(95000 + 6000, 6000)).toThrow(ERRO_SEM_FUNDOS_REFORCO)
      expect(numGastos()).toBe(0)
      expect(reforcoNecessidade()).toBe(95000)
      gastarDaCorretora(95000 + 4000, 4000)
      expect(reforcoNecessidade()).toBe(99000)
    })

    it('a Poupança não se reforça', () => {
      criarPlano('10-2026')
      expect(() => gastarComReforco('10-2026', 100, 'Poupanca', 100)).toThrow(ERRO_REFORCO_CATEGORIA)
      expect(numGastos()).toBe(0)
    })
  })

  describe('contas Refeição', () => {
    function contaRefeicao(): number {
      const conta = criarRecurso(ctx, configRecurso('contas'), {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Refeição',
        iban_id: 'REF1',
        valor: 50000,
        nome: 'Cartão Refeição',
      })
      return Number(conta.id_conta)
    }

    function gastarNaRefeicao(idRefeicao: number, subtipo: string) {
      const corpo = { ...corpoGasto('10-2026', 1000, 'Necessidade'), id_conta: idRefeicao, subtipo }
      return comRegrasDeGasto(ctx, corpo, null, () => criarRecurso(ctx, configRecurso('gastos'), corpo))
    }

    it('só aceitam gastos do subtipo Alimentação', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 100000)
      const idRefeicao = contaRefeicao()
      expect(() => gastarNaRefeicao(idRefeicao, 'Outros')).toThrow(ERRO_REFEICAO_ALIMENTACAO)
      expect(() => gastarNaRefeicao(idRefeicao, 'Transporte')).toThrow(ERRO_REFEICAO_ALIMENTACAO)
      expect(numGastos()).toBe(0)
      gastarNaRefeicao(idRefeicao, 'Alimentação')
      expect(numGastos()).toBe(1)
    })

    it('ao editar, recusa mudar o subtipo ou passar um gasto de outro subtipo para a Refeição', () => {
      criarPlano('10-2026')
      rendimento('10-2026', 100000)
      const idRefeicao = contaRefeicao()
      const idGasto = String(gastarNaRefeicao(idRefeicao, 'Alimentação').id_gasto)
      const atualizar = (corpo: Record<string, unknown>) =>
        comRegrasDeGasto(ctx, corpo, obterRecurso(ctx, configRecurso('gastos'), idGasto), () =>
          atualizarRecurso(ctx, configRecurso('gastos'), idGasto, corpo),
        )
      expect(() => atualizar({ subtipo: 'Outros' })).toThrow(ERRO_REFEICAO_ALIMENTACAO)
      atualizar({ descricao: 'Almoço' })

      // Um gasto «Outros» noutra conta não pode passar para a conta Refeição.
      const outro = gastar('10-2026', 500, 'Necessidade')
      const idOutro = String(outro.id_gasto)
      expect(() =>
        comRegrasDeGasto(ctx, { id_conta: idRefeicao }, obterRecurso(ctx, configRecurso('gastos'), idOutro), () =>
          atualizarRecurso(ctx, configRecurso('gastos'), idOutro, { id_conta: idRefeicao }),
        ),
      ).toThrow(ERRO_REFEICAO_ALIMENTACAO)
    })
  })
})
