import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso, obterRecurso, type ContextoBD } from '../../app/db/repositorio'
import {
  investir,
  levantamento,
  resgatar,
  transferencia,
  anularTransferencia,
  anularTransferenciaPorId,
  transferirAcoes,
  ERRO_TRANSFERIR_ACOES_DESTINO,
  ERRO_TRANSFERIR_ACOES_NENHUMA,
  ERRO_TRANSFERIR_ACOES_ORIGEM,
  ERRO_TRANSFERIR_ACOES_QUANTIDADE,
} from '../../app/db/operacoes'

let SQL: SqlJsStatic
let ctx: ContextoBD

beforeEach(async () => {
  SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
})

function criarConta(campos: Record<string, unknown> = {}) {
  return criarRecurso(ctx, configRecurso('contas'), {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    iban_id: 'PT50',
    nome: 'Conta',
    ...campos,
  }) as { id_conta: number; valor: number; valor_investido: number; valor_atual: number }
}

function criarContaInvestimento(valorLiquido = 100000) {
  return criarConta({
    tipo_de_conta: 'Investimento',
    iban_id: 'PT51',
    nome: 'Corretora',
    valor: valorLiquido,
  })
}

describe('operações financeiras (investir / resgatar / transferência)', () => {
  it('investir debita o saldo líquido e incrementa o valor investido', () => {
    const conta = criarContaInvestimento(100000)

    investir(ctx, { id_conta: conta.id_conta, valor: 50000, data: '2026-10-01' })

    const depois = obterRecurso(ctx, configRecurso('contas'), conta.id_conta)
    expect(depois.valor).toBe(50000)
    expect(depois.valor_investido).toBe(50000)

    // Regista um movimento (débito) no livro-razão.
    const movimentos = ctx.consultar('SELECT * FROM Movimento')
    expect(movimentos).toHaveLength(1)
    expect(movimentos[0].valor).toBe(-50000)
    expect(movimentos[0].origem_investimento).toBe(1)
  })

  it('investir recusa saldo líquido insuficiente', () => {
    const conta = criarContaInvestimento(100)
    expect(() => investir(ctx, { id_conta: conta.id_conta, valor: 200, data: '2026-10-01' })).toThrow(
      'Valor líquido insuficiente.',
    )
  })

  it('resgatar credita o valor líquido e reduz investido/atual proporcionalmente', () => {
    const conta = criarConta({
      tipo_de_conta: 'Investimento',
      iban_id: 'PT51',
      nome: 'Corretora',
      valor: 10000,
      valor_investido: 50000,
      valor_atual: 60000,
    })

    resgatar(ctx, { id_conta: conta.id_conta, data: '2026-10-01', valor: 30000 })

    const depois = obterRecurso(ctx, configRecurso('contas'), conta.id_conta)
    // investido resgatado = 50000 * 30000 / 60000 = 25000
    expect(depois.valor_investido).toBe(25000)
    expect(depois.valor_atual).toBe(30000)
    expect(depois.valor).toBe(40000) // 10000 + 30000 (movimento de crédito)
  })

  it('resgatar recusa valor acima do valor atual', () => {
    const conta = criarConta({
      tipo_de_conta: 'Investimento',
      iban_id: 'PT51',
      nome: 'Corretora',
      valor_investido: 50000,
      valor_atual: 10000,
    })
    expect(() => resgatar(ctx, { id_conta: conta.id_conta, data: '2026-10-01', valor: 20000 })).toThrow(
      'O valor a resgatar não pode exceder o valor atual.',
    )
  })

  it('transferência cria dois movimentos atómicos e atualiza os saldos', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
    })

    expect(obterRecurso(ctx, configRecurso('contas'), origem.id_conta).valor).toBe(70000)
    expect(obterRecurso(ctx, configRecurso('contas'), destino.id_conta).valor).toBe(30000)

    const movimentos = ctx.consultar('SELECT * FROM Movimento ORDER BY id_movimento')
    expect(movimentos).toHaveLength(2)
    expect(movimentos[0].valor).toBe(-30000)
    expect(movimentos[1].valor).toBe(30000)
  })

  it('transferência recusa conta de origem igual à de destino', () => {
    const conta = criarConta({ nome: 'Única', valor: 100000 })
    expect(() =>
      transferencia(ctx, {
        id_conta_origem: conta.id_conta,
        id_conta_destino: conta.id_conta,
        data: '2026-10-01',
        valor: 1000,
      }),
    ).toThrow('A conta de origem e a de destino têm de ser diferentes.')
  })

  it('transferência de Poupança só para a sua conta à Ordem associada', () => {
    const ordem = criarConta({ nome: 'Ordem', valor: 100000 })
    const poupanca = criarConta({
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Normal',
      iban_id: 'PT52',
      nome: 'Poupança',
      id_conta_mae: ordem.id_conta,
      valor: 10000,
    })
    const outraOrdem = criarConta({ nome: 'Outra Ordem', valor: 0 })

    expect(() =>
      transferencia(ctx, {
        id_conta_origem: poupanca.id_conta,
        id_conta_destino: outraOrdem.id_conta,
        data: '2026-10-01',
        valor: 1000,
      }),
    ).toThrow('Uma conta Poupança só pode transferir para a sua conta à Ordem associada.')
  })

  it('transferência com taxa regista um gasto de Necessidade', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    // Plano + percentagens para validar o orçamento da taxa.
    criarRecurso(ctx, configRecurso('planos'), {
      mes_ano: '10-2026',
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
    })
    criarRecurso(ctx, configRecurso('percentagens-plano'), {
      mes_ano: '10-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 100,
      percentagem_lazer: 0,
      percentagem_poupanca: 0,
    })
    criarRecurso(ctx, configRecurso('rendimentos'), {
      mes_ano: '10-2026',
      id_conta: origem.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
      data: '2026-10-01',
    })

    transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
      taxa: 1000,
    })

    const gastos = ctx.consultar("SELECT * FROM Gasto WHERE subtipo = 'Financeiros / Obrigações'")
    expect(gastos).toHaveLength(1)
    expect(gastos[0].valor).toBe(1000)
  })

  it('transferência regista a conta contraparte e um id de transferência partilhado', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    const resultado = transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
    })

    const movimentos = ctx.consultar('SELECT * FROM Movimento ORDER BY id_movimento')
    expect(movimentos).toHaveLength(2)
    expect(movimentos[0].id_conta_contraparte).toBe(destino.id_conta)
    expect(movimentos[1].id_conta_contraparte).toBe(origem.id_conta)
    expect(movimentos[0].id_transferencia).toBe(resultado.id_transferencia)
    expect(movimentos[1].id_transferencia).toBe(resultado.id_transferencia)
  })

  it('anular transferência desfaz as duas pernas e devolve o valor à origem', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
    })
    const credito = ctx.consultar('SELECT id_movimento FROM Movimento WHERE id_conta = ?', [
      destino.id_conta,
    ])[0]

    anularTransferencia(ctx, Number(credito.id_movimento))

    // Ambas as contas voltam ao estado anterior e os movimentos desaparecem.
    expect(obterRecurso(ctx, configRecurso('contas'), origem.id_conta).valor).toBe(100000)
    expect(obterRecurso(ctx, configRecurso('contas'), destino.id_conta).valor).toBe(0)
    expect(ctx.consultar('SELECT * FROM Movimento')).toHaveLength(0)
  })

  it('anular transferência recusa quando o destino já não tem o valor (saídas posteriores)', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
    })
    // Saída posterior no destino (gasta parte do valor recebido).
    criarRecurso(ctx, configRecurso('movimentos'), {
      id_conta: destino.id_conta,
      tipo_operacao: 'Pagamento',
      data: '2026-10-02',
      descricao: 'Compra',
      valor: -10000,
    })
    const credito = ctx.consultar('SELECT id_movimento FROM Movimento WHERE id_conta = ? AND valor > 0', [
      destino.id_conta,
    ])[0]

    expect(() => anularTransferencia(ctx, Number(credito.id_movimento))).toThrow(
      /já não está totalmente disponível/,
    )

    // Nada foi alterado: os três movimentos continuam.
    expect(ctx.consultar('SELECT * FROM Movimento')).toHaveLength(3)
  })

  it('anular transferência é idempotente (anular por id de transferência já inexistente)', () => {
    const origem = criarConta({ nome: 'Origem', valor: 100000 })
    const destino = criarConta({ nome: 'Destino', valor: 0 })

    const r = transferencia(ctx, {
      id_conta_origem: origem.id_conta,
      id_conta_destino: destino.id_conta,
      data: '2026-10-01',
      valor: 30000,
    })
    const credito = ctx.consultar('SELECT id_movimento FROM Movimento WHERE id_conta = ?', [
      destino.id_conta,
    ])[0]

    anularTransferencia(ctx, Number(credito.id_movimento))
    // Reanular (ex.: evento reentregue na sincronização) não falha nem altera.
    expect(() => anularTransferenciaPorId(ctx, r.id_transferencia)).not.toThrow()
    expect(ctx.consultar('SELECT * FROM Movimento')).toHaveLength(0)
  })

  it('depósito negativo (Acerto) debita a conta', () => {
    const conta = criarConta({ nome: 'Conta', valor: 100000 })

    criarRecurso(ctx, configRecurso('movimentos'), {
      id_conta: conta.id_conta,
      tipo_operacao: 'Acerto',
      data: '2026-10-01',
      descricao: 'Acerto de saldo a mais',
      valor: -25000,
    })

    expect(obterRecurso(ctx, configRecurso('contas'), conta.id_conta).valor).toBe(75000)
    const mov = ctx.consultar('SELECT * FROM Movimento')[0]
    expect(mov.tipo_operacao).toBe('Acerto')
    expect(mov.valor).toBe(-25000)
  })

  it('Acerto pode debitar mesmo sem saldo suficiente (correção não é barrada)', () => {
    const conta = criarConta({ nome: 'Conta', valor: 0 })

    // Acerto de -10000 (100€) com saldo 0: correção manual não deve ser barrada.
    criarRecurso(ctx, configRecurso('movimentos'), {
      id_conta: conta.id_conta,
      tipo_operacao: 'Acerto',
      data: '2026-10-01',
      descricao: 'Acerto',
      valor: -10000,
    })

    expect(obterRecurso(ctx, configRecurso('contas'), conta.id_conta).valor).toBe(-10000)
  })

  it('um débito que não é Acerto continua barrado por "Saldo insuficiente"', () => {
    const conta = criarConta({ nome: 'Conta', valor: 0 })

    expect(() =>
      criarRecurso(ctx, configRecurso('movimentos'), {
        id_conta: conta.id_conta,
        tipo_operacao: 'Pagamento',
        data: '2026-10-01',
        descricao: 'Compra',
        valor: -10000,
      }),
    ).toThrow('Saldo insuficiente')
  })
})

describe('levantamento (conta à Ordem → carteira física / bolso)', () => {
  const criarCarteira = (campos: Record<string, unknown> = {}) =>
    criarConta({ tipo_de_conta: 'Carteira', iban_id: 'Carteira física', nome: 'Bolso', ...campos })
  const saldo = (id: number) => obterRecurso(ctx, configRecurso('contas'), id).valor

  it('debita a conta à Ordem (valor + taxa) e credita a carteira', () => {
    const ordem = criarConta({ valor: 10000, nome: 'Banco' })
    const bolso = criarCarteira()

    levantamento(ctx, { id_conta: ordem.id_conta, id_conta_destino: bolso.id_conta, data: '2026-10-01', valor: 5000, taxa: 150 })

    expect(saldo(ordem.id_conta)).toBe(4850)
    expect(saldo(bolso.id_conta)).toBe(5000)
    const movimentos = ctx.consultar(
      'SELECT id_conta, tipo_operacao, valor, descricao, id_conta_contraparte, id_transferencia FROM Movimento ORDER BY id_movimento',
    )
    expect(movimentos).toEqual([
      { id_conta: ordem.id_conta, tipo_operacao: 'Levantamento', valor: -5000, descricao: 'Levantamento para Bolso', id_conta_contraparte: bolso.id_conta, id_transferencia: 1 },
      { id_conta: bolso.id_conta, tipo_operacao: 'Levantamento', valor: 5000, descricao: 'Levantamento de Banco', id_conta_contraparte: ordem.id_conta, id_transferencia: 1 },
      { id_conta: ordem.id_conta, tipo_operacao: 'Comissão', valor: -150, descricao: 'Taxa de levantamento', id_conta_contraparte: null, id_transferencia: null },
    ])
  })

  it('anular o levantamento devolve o valor à conta à Ordem (a taxa fica)', () => {
    const ordem = criarConta({ valor: 10000 })
    const bolso = criarCarteira()
    const r = levantamento(ctx, { id_conta: ordem.id_conta, id_conta_destino: bolso.id_conta, data: '2026-10-01', valor: 4000, taxa: 100 })

    anularTransferencia(ctx, Number(r.movimento.id_movimento))

    expect(saldo(ordem.id_conta)).toBe(9900)
    expect(saldo(bolso.id_conta)).toBe(0)
  })

  it('exige uma carteira da mesma moeda', () => {
    const ordem = criarConta({ valor: 10000 })
    const outraOrdem = criarConta({ valor: 0, iban_id: 'PT99' })
    const bolsoUsd = criarCarteira({ moeda: 'Dólar', sigla_da_moeda: 'USD' })
    const base = { id_conta: ordem.id_conta, data: '2026-10-01', valor: 100 }
    expect(() => levantamento(ctx, base)).toThrow('Escolhe a carteira física / bolso que recebe o levantamento.')
    expect(() => levantamento(ctx, { ...base, id_conta_destino: outraOrdem.id_conta })).toThrow(
      'Escolhe a carteira física / bolso que recebe o levantamento.',
    )
    expect(() => levantamento(ctx, { ...base, id_conta_destino: bolsoUsd.id_conta })).toThrow(
      'A carteira física / bolso tem de ser da mesma moeda da conta à Ordem.',
    )
  })

  it('recusa quando o valor mais a taxa passam o saldo (e não grava nada)', () => {
    const ordem = criarConta({ valor: 10000 })
    const bolso = criarCarteira()
    expect(() =>
      levantamento(ctx, { id_conta: ordem.id_conta, id_conta_destino: bolso.id_conta, data: '2026-10-01', valor: 9950, taxa: 100 }),
    ).toThrow('O valor mais a taxa ultrapassam o saldo disponível da conta.')
    expect(ctx.consultar('SELECT * FROM Movimento')).toHaveLength(0)
    expect(saldo(ordem.id_conta)).toBe(10000)
  })

  it('só aceita levantar de contas à Ordem (nem da carteira nem de outras)', () => {
    const bolso = criarCarteira({ valor: 10000 })
    const outro = criarCarteira({ nome: 'Outro' })
    const corretora = criarContaInvestimento(10000)
    for (const origem of [bolso, corretora]) {
      expect(() =>
        levantamento(ctx, { id_conta: origem.id_conta, id_conta_destino: outro.id_conta, data: '2026-10-01', valor: 100 }),
      ).toThrow('Só as contas à Ordem permitem levantamentos.')
    }
  })

  it('valida valor, taxa e data', () => {
    const ordem = criarConta({ valor: 10000 })
    const bolso = criarCarteira()
    const base = { id_conta: ordem.id_conta, id_conta_destino: bolso.id_conta, data: '2026-10-01', valor: 100 }
    expect(() => levantamento(ctx, { ...base, valor: 0 })).toThrow('O valor tem de ser maior que zero.')
    expect(() => levantamento(ctx, { ...base, taxa: -1 })).toThrow('A taxa do levantamento não pode ser negativa.')
    expect(() => levantamento(ctx, { ...base, data: '' })).toThrow('Indica a data do levantamento.')
  })
})

describe('carteira física / bolso', () => {
  const criarCarteira = (campos: Record<string, unknown> = {}) =>
    criarConta({ tipo_de_conta: 'Carteira', iban_id: 'Carteira física', nome: 'Bolso', ...campos })

  it('transfere como uma conta à Ordem: para Ordem, carteiras e corretoras', () => {
    const bolso = criarCarteira({ valor: 30000 })
    const ordem = criarConta()
    const outro = criarCarteira({ nome: 'Outro' })
    const corretora = criarContaInvestimento(0)
    for (const destino of [ordem, outro, corretora]) {
      transferencia(ctx, { id_conta_origem: bolso.id_conta, id_conta_destino: destino.id_conta, data: '2026-10-01', valor: 1000 })
    }
    expect(obterRecurso(ctx, configRecurso('contas'), bolso.id_conta).valor).toBe(27000)
    // E a conta à Ordem pode transferir para a carteira.
    transferencia(ctx, { id_conta_origem: ordem.id_conta, id_conta_destino: bolso.id_conta, data: '2026-10-01', valor: 500 })
    expect(obterRecurso(ctx, configRecurso('contas'), bolso.id_conta).valor).toBe(27500)
  })

  it('não transfere para Poupanças nem para Refeição', () => {
    const ordem = criarConta()
    const bolso = criarCarteira({ valor: 30000 })
    const poupanca = criarConta({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', id_conta_mae: ordem.id_conta })
    const refeicao = criarConta({ tipo_de_conta: 'Refeição', nome: 'Refeição' })
    expect(() =>
      transferencia(ctx, { id_conta_origem: bolso.id_conta, id_conta_destino: poupanca.id_conta, data: '2026-10-01', valor: 100 }),
    ).toThrow('Uma carteira física / bolso só pode transferir para contas à Ordem, outras carteiras ou uma corretora.')
    expect(() =>
      transferencia(ctx, { id_conta_origem: bolso.id_conta, id_conta_destino: refeicao.id_conta, data: '2026-10-01', valor: 100 }),
    ).toThrow('As contas de Refeição só permitem gastos e depósitos, não transferências.')
  })

  it('uma Poupança não pode ficar ligada a uma carteira', () => {
    const bolso = criarCarteira()
    expect(() =>
      criarConta({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', id_conta_mae: bolso.id_conta }),
    ).toThrow('A conta Poupança tem de estar associada a uma conta à Ordem')
  })
})

describe('transferência entre moedas diferentes (contas à Ordem, com câmbio)', () => {
  function contas() {
    const eur = criarConta({ nome: 'Ordem EUR', valor: 100000 })
    const stn = criarConta({ nome: 'Ordem STN', moeda: 'Dobra', sigla_da_moeda: 'STN', iban_id: 'ST01', valor: 0 })
    return { eur, stn }
  }

  it('debita o valor na moeda de origem e credita o valor convertido no destino', () => {
    const { eur, stn } = contas()
    transferencia(ctx, {
      id_conta_origem: eur.id_conta,
      id_conta_destino: stn.id_conta,
      valor: 10000,
      cambio: 24.5,
      data: '2026-11-16',
    })
    expect(obterRecurso(ctx, configRecurso('contas'), eur.id_conta).valor).toBe(90000)
    expect(obterRecurso(ctx, configRecurso('contas'), stn.id_conta).valor).toBe(245000)
    const movs = ctx.consultar('SELECT valor, descricao FROM Movimento ORDER BY id_movimento') as {
      valor: number
      descricao: string
    }[]
    expect(movs.map((m) => m.valor)).toEqual([-10000, 245000])
    expect(movs[0]!.descricao).toContain('1 EUR = 24,5 STN')
  })

  it('guarda a taxa usada nos câmbios do utilizador, só se o par ainda não existir', () => {
    const { eur, stn } = contas()
    const cambios = () => ctx.consultar('SELECT sigla_destino, sigla_moeda, valor FROM Taxa_Cambio')
    transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: stn.id_conta, valor: 100, cambio: 24.5, data: '2026-11-16' })
    expect(cambios()).toEqual([{ sigla_destino: 'EUR', sigla_moeda: 'STN', valor: 24.5 }])
    // Já existe (mesmo no sentido inverso): não duplica nem altera.
    transferencia(ctx, { id_conta_origem: stn.id_conta, id_conta_destino: eur.id_conta, valor: 1000, cambio: 0.05, data: '2026-11-16' })
    transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: stn.id_conta, valor: 100, cambio: 25, data: '2026-11-16' })
    expect(cambios()).toEqual([{ sigla_destino: 'EUR', sigla_moeda: 'STN', valor: 24.5 }])
  })

  it('arredonda o valor convertido ao cêntimo', () => {
    const { eur, stn } = contas()
    transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: stn.id_conta, valor: 333, cambio: 0.0408, data: '2026-11-16' })
    expect(obterRecurso(ctx, configRecurso('contas'), stn.id_conta).valor).toBe(14) // 3,33 × 0,0408 = 0,135864
  })

  it('exige a taxa de câmbio', () => {
    const { eur, stn } = contas()
    for (const cambio of [undefined, 0, -1, 'abc']) {
      expect(() =>
        transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: stn.id_conta, valor: 1000, cambio, data: '2026-11-16' }),
      ).toThrow('Indica a taxa de câmbio')
    }
    expect(ctx.consultar('SELECT * FROM Movimento')).toHaveLength(0)
  })

  it('só entre contas à Ordem: recusa outras transferências entre moedas', () => {
    const { eur } = contas()
    const carteira = criarConta({ nome: 'Bolso STN', tipo_de_conta: 'Carteira', moeda: 'Dobra', sigla_da_moeda: 'STN', iban_id: 'X' })
    const corretora = criarConta({ nome: 'Corretora USD', tipo_de_conta: 'Investimento', moeda: 'Dólar', sigla_da_moeda: 'USD', iban_id: 'Y' })
    for (const destino of [carteira, corretora]) {
      expect(() =>
        transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: destino.id_conta, valor: 1000, cambio: 2, data: '2026-11-16' }),
      ).toThrow('Só é possível transferir entre moedas diferentes')
    }
  })

  it('anular desfaz as duas pernas (com valores diferentes)', () => {
    const { eur, stn } = contas()
    const r = transferencia(ctx, { id_conta_origem: eur.id_conta, id_conta_destino: stn.id_conta, valor: 10000, cambio: 24.5, data: '2026-11-16' })
    anularTransferencia(ctx, Number(r.origem.id_movimento))
    expect(obterRecurso(ctx, configRecurso('contas'), eur.id_conta).valor).toBe(100000)
    expect(obterRecurso(ctx, configRecurso('contas'), stn.id_conta).valor).toBe(0)
  })

  it('na mesma moeda o câmbio é ignorado', () => {
    const a = criarConta({ nome: 'A', valor: 10000 })
    const b = criarConta({ nome: 'B', iban_id: 'PT51' })
    transferencia(ctx, { id_conta_origem: a.id_conta, id_conta_destino: b.id_conta, valor: 1000, cambio: 3, data: '2026-11-16' })
    expect(obterRecurso(ctx, configRecurso('contas'), b.id_conta).valor).toBe(1000)
  })
})

describe('transferir ações entre contas de investimento', () => {
  function posicao(idConta: number, nome: string, quantidade: number) {
    return criarRecurso(ctx, configRecurso('posicoes-investimento'), {
      id_conta: idConta,
      tipo: 'Ação',
      ticker: nome,
      nome,
      industria: 'Tecnologia',
      quantidade,
      data_compra: '2026-01-10',
      preco_medio: 15000,
      preco_venda_hoje: 18000,
      estrategia: 'Acumular',
      capitalizacao: 'Large Cap',
      pais: 'Estados Unidos',
      bolsa_nome: 'NASDAQ',
      bolsa_codigo: 'XNAS',
      preco_ultimo: 17000,
    }) as { id_posicao: number }
  }
  const daConta = (idConta: number) =>
    ctx.consultar('SELECT nome, quantidade, industria, data_compra FROM Posicao_Investimento WHERE id_conta = ? ORDER BY nome', [
      idConta,
    ])

  it('a ação inteira muda de conta; uma parte divide-se pelas duas', () => {
    const origem = criarContaInvestimento()
    const destino = criarConta({ tipo_de_conta: 'Investimento', iban_id: 'PT52', nome: 'Outra corretora' })
    const apple = posicao(origem.id_conta, 'Apple', 10)
    const msft = posicao(origem.id_conta, 'Microsoft', 4)
    ctx.executar("UPDATE Posicao_Investimento SET atualizado_em = '2026-01-12 10:00:00'")

    const r = transferirAcoes(ctx, {
      id_conta_destino: destino.id_conta,
      itens: [
        { id_posicao: apple.id_posicao, quantidade: 10 },
        { id_posicao: msft.id_posicao, quantidade: 1.5 },
      ],
    })

    expect(r.transferidas).toBe(2)
    expect(daConta(origem.id_conta)).toEqual([
      { nome: 'Microsoft', quantidade: 2.5, industria: 'Tecnologia', data_compra: '2026-01-10' },
    ])
    expect(daConta(destino.id_conta)).toEqual([
      { nome: 'Apple', quantidade: 10, industria: 'Tecnologia', data_compra: '2026-01-10' },
      { nome: 'Microsoft', quantidade: 1.5, industria: 'Tecnologia', data_compra: '2026-01-10' },
    ])
    // A parte que passa leva o preço médio, o último preço, o PAQVH, a estratégia e a capitalização.
    expect(
      ctx.consultar(
        'SELECT preco_medio, preco_venda_hoje, preco_ultimo, estrategia, capitalizacao, pais, bolsa_nome, bolsa_codigo FROM Posicao_Investimento WHERE id_conta = ?',
        [destino.id_conta],
      ),
    ).toEqual([
      { preco_medio: 15000, preco_venda_hoje: 18000, preco_ultimo: 17000, estrategia: 'Acumular', capitalizacao: 'Large Cap', pais: 'Estados Unidos', bolsa_nome: 'NASDAQ', bolsa_codigo: 'XNAS' },
      { preco_medio: 15000, preco_venda_hoje: 18000, preco_ultimo: 17000, estrategia: 'Acumular', capitalizacao: 'Large Cap', pais: 'Estados Unidos', bolsa_nome: 'NASDAQ', bolsa_codigo: 'XNAS' },
    ])
    // Transferir não conta como atualização da ação: a data mantém-se nas duas contas.
    expect(ctx.consultar('SELECT DISTINCT atualizado_em FROM Posicao_Investimento')).toEqual([
      { atualizado_em: '2026-01-12 10:00:00' },
    ])
    // Não mexe em dinheiro.
    expect(ctx.consultar('SELECT COUNT(*) AS n FROM Movimento')[0]!.n).toBe(0)
  })

  it('a moeda do ativo passa com a ação; a taxa mantém-se se a conta de destino for da mesma moeda', () => {
    const origem = criarContaInvestimento()
    const destino = criarConta({ tipo_de_conta: 'Investimento', iban_id: 'PT52', nome: 'Outra corretora' })
    const emDolar = (nome: string, quantidade: number) =>
      criarRecurso(ctx, configRecurso('posicoes-investimento'), {
        id_conta: origem.id_conta,
        tipo: 'Ação',
        ticker: nome,
        nome,
        industria: 'Tecnologia',
        quantidade,
        sigla_da_moeda: 'USD',
        taxa_cambio: 0.92,
      }) as { id_posicao: number }
    const a = emDolar('A', 2)
    const b = emDolar('B', 4)
    const antiga = posicao(origem.id_conta, 'Antiga', 1)
    transferirAcoes(ctx, {
      id_conta_destino: destino.id_conta,
      itens: [
        { id_posicao: a.id_posicao, quantidade: 2 },
        { id_posicao: b.id_posicao, quantidade: 1 },
        { id_posicao: antiga.id_posicao, quantidade: 1 },
      ],
    })
    expect(
      ctx.consultar('SELECT nome, sigla_da_moeda, taxa_cambio FROM Posicao_Investimento WHERE id_conta = ? ORDER BY nome', [
        destino.id_conta,
      ]),
    ).toEqual([
      { nome: 'A', sigla_da_moeda: 'USD', taxa_cambio: 0.92 },
      { nome: 'Antiga', sigla_da_moeda: 'EUR', taxa_cambio: null },
      { nome: 'B', sigla_da_moeda: 'USD', taxa_cambio: 0.92 },
    ])
  })

  it('aceita uma Poupança Investimento como destino', () => {
    const origem = criarContaInvestimento()
    const ordem = criarConta({ iban_id: 'PT60', nome: 'Ordem' })
    const poupanca = criarConta({
      tipo_de_conta: 'Poupança',
      subtipo_de_conta: 'Poupança Investimento',
      id_conta_mae: ordem.id_conta,
      iban_id: 'PT61',
      nome: 'PPR',
    })
    const etf = posicao(origem.id_conta, 'ETF Mundo', 3)
    transferirAcoes(ctx, { id_conta_destino: poupanca.id_conta, itens: [{ id_posicao: etf.id_posicao, quantidade: 3 }] })
    expect(daConta(poupanca.id_conta)).toHaveLength(1)
  })

  it('recusa destino inválido, nenhuma ação, quantidades erradas e origens diferentes', () => {
    const origem = criarContaInvestimento()
    const outra = criarConta({ tipo_de_conta: 'Investimento', iban_id: 'PT52', nome: 'Outra' })
    const ordem = criarConta({ iban_id: 'PT60', nome: 'Ordem' })
    const a = posicao(origem.id_conta, 'A', 5)
    const b = posicao(outra.id_conta, 'B', 5)
    const um = (id: number, quantidade: number) => [{ id_posicao: id, quantidade }]

    expect(() => transferirAcoes(ctx, { id_conta_destino: origem.id_conta, itens: um(a.id_posicao, 1) })).toThrow(
      ERRO_TRANSFERIR_ACOES_DESTINO,
    )
    expect(() => transferirAcoes(ctx, { id_conta_destino: ordem.id_conta, itens: um(a.id_posicao, 1) })).toThrow(
      ERRO_TRANSFERIR_ACOES_DESTINO,
    )
    expect(() => transferirAcoes(ctx, { id_conta_destino: outra.id_conta, itens: [] })).toThrow(
      ERRO_TRANSFERIR_ACOES_NENHUMA,
    )
    expect(() => transferirAcoes(ctx, { id_conta_destino: outra.id_conta, itens: um(a.id_posicao, 6) })).toThrow(
      ERRO_TRANSFERIR_ACOES_QUANTIDADE,
    )
    expect(() => transferirAcoes(ctx, { id_conta_destino: outra.id_conta, itens: um(a.id_posicao, 0) })).toThrow(
      ERRO_TRANSFERIR_ACOES_QUANTIDADE,
    )
    expect(() =>
      transferirAcoes(ctx, { id_conta_destino: ordem.id_conta, itens: [...um(a.id_posicao, 1), ...um(b.id_posicao, 1)] }),
    ).toThrow(ERRO_TRANSFERIR_ACOES_ORIGEM)
    // Nada mudou.
    expect(daConta(origem.id_conta)).toHaveLength(1)
    expect(daConta(origem.id_conta)[0]!.quantidade).toBe(5)
  })
})
