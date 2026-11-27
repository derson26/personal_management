import { describe, expect, it } from 'vitest'
import { calcularPlanos, distribuirPorPercentagens, planoMaisRecente, transferenciasPoupancaPorMes } from '../../app/utils/plano'
import type { Gasto, PercentagensPlano, Plano, Rendimento } from '../../app/types/dominio'

const plano = (mes_ano: string, sigla = 'EUR'): Plano => ({
  id_plano: `${mes_ano}|${sigla}`,
  mes_ano,
  moeda: sigla,
  sigla_da_moeda: sigla,
  estado: 'Ativo',
})
const perc = (
  mes_ano: string,
  n: number,
  l: number,
  p: number,
  reforco = { n: 0, l: 0, p: 0 },
  sigla_da_moeda = 'EUR',
): PercentagensPlano => ({
  id_percentagem_plano: 1,
  mes_ano,
  sigla_da_moeda,
  percentagem_necessidade: n,
  percentagem_lazer: l,
  percentagem_poupanca: p,
  reforco_necessidade: reforco.n,
  reforco_lazer: reforco.l,
  reforco_poupanca: reforco.p,
})
const rend = (mes_ano: string, valor: number): Rendimento => ({
  id_rendimento: 1,
  mes_ano,
  id_conta: 1,
  moeda: 'Euro',
  sigla_da_moeda: 'EUR',
  tipo_de_rendimento: 'Salario',
  valor,
  descricao: 'Salário',
  data: null,
})
const gasto = (mes_ano: string, tipo: string, valor: number): Gasto => ({
  id_gasto: 1,
  mes_ano,
  id_conta: 1,
  moeda: 'Euro',
  sigla_da_moeda: 'EUR',
  tipo_de_gasto: tipo,
  subtipo: 'Outros',
  valor,
  descricao: 'x',
  data: null,
})

describe('rendimento transferido do plano anterior', () => {
  it('a sobra de Necessidade + Lazer (sem Poupança) entra no plano seguinte e é distribuída pelas suas percentagens', () => {
    // Outubro: 1000 € → N 500, L 200, P 300. Gasta N 450 e L 150: sobram 50 + 50 = 100 €.
    // Novembro: N 50 %, L 10 %, P 40 %, sem rendimentos registados → 50 €, 10 €, 40 €.
    const r = calcularPlanos(
      [plano('11-2026'), plano('10-2026')],
      [perc('10-2026', 0.5, 0.2, 0.3), perc('11-2026', 0.5, 0.1, 0.4)],
      [rend('10-2026', 100_000)],
      [gasto('10-2026', 'Necessidade', 45_000), gasto('10-2026', 'Lazer', 15_000), gasto('10-2026', 'Poupanca', 1_000)],
    )
    expect(r['10-2026|EUR']!.rendimentoTransferido).toBe(0)
    expect(r['10-2026|EUR']!.sobraTransferivel).toBe(10_000)
    const nov = r['11-2026|EUR']!
    expect(nov.rendimentoTransferido).toBe(10_000)
    expect(nov.rendimentoTotal).toBe(10_000)
    expect(nov.categorias.map((c) => [c.tipo, c.base])).toEqual([
      ['Necessidade', 5_000],
      ['Lazer', 1_000],
      ['Poupanca', 4_000],
    ])
  })

  it('soma o transferido aos rendimentos registados do plano novo', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026')],
      [perc('10-2026', 0.5, 0.5, 0), perc('11-2026', 0.5, 0.1, 0.4)],
      [rend('10-2026', 10_000), rend('11-2026', 100_000)],
      [],
    )
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(10_000)
    expect(r['11-2026|EUR']!.rendimentoTotal).toBe(110_000)
    expect(r['11-2026|EUR']!.categorias[0]!.base).toBe(55_000)
  })

  it('uma categoria a negativo não reduz a outra (só entram sobras positivas)', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026')],
      [perc('10-2026', 0.5, 0.5, 0), perc('11-2026', 1, 0, 0)],
      [rend('10-2026', 10_000)],
      [gasto('10-2026', 'Lazer', 7_000)],
    )
    // N sobra 5000; L fica a -2000 → transfere só 5000.
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(5_000)
  })

  it('a sobra de Poupança não transita', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026')],
      [perc('10-2026', 0, 0, 1), perc('11-2026', 1, 0, 0)],
      [rend('10-2026', 10_000)],
      [],
    )
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(0)
  })

  it('o reforço conta para a sobra e a cadeia continua pelos planos seguintes', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026'), plano('12-2026')],
      [perc('10-2026', 1, 0, 0, { n: 500, l: 0, p: 0 }), perc('11-2026', 0.5, 0.5, 0), perc('12-2026', 1, 0, 0)],
      [rend('10-2026', 1_000)],
      [],
    )
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(1_500)
    expect(r['12-2026|EUR']!.rendimentoTransferido).toBe(1_500)
  })

  it('um plano sem percentagens não distribui nem passa nada ao seguinte', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026'), plano('12-2026')],
      [perc('10-2026', 1, 0, 0), perc('12-2026', 1, 0, 0)],
      [rend('10-2026', 1_000)],
      [],
    )
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(1_000)
    expect(r['11-2026|EUR']!.categorias).toEqual([])
    expect(r['12-2026|EUR']!.rendimentoTransferido).toBe(0)
  })

  it('identifica o plano mais recente', () => {
    expect(planoMaisRecente([plano('12-2025'), plano('01-2026'), plano('11-2025')])?.mes_ano).toBe('01-2026')
  })
})

describe('Poupança: transferências entre a Ordem e as contas Poupança', () => {
  const contas = [
    { id_conta: 1, tipo_de_conta: 'Ordem', sigla_da_moeda: 'EUR' },
    { id_conta: 2, tipo_de_conta: 'Poupança', sigla_da_moeda: 'EUR' },
    { id_conta: 3, tipo_de_conta: 'Investimento', sigla_da_moeda: 'EUR' },
  ]
  // Perna de crédito de uma transferência (a de débito é ignorada).
  const credito = (de: number, para: number, valor: number, data = '2026-10-15', id = 1) => [
    { id_conta: de, id_conta_contraparte: para, data, valor: -valor, id_transferencia: id },
    { id_conta: para, id_conta_contraparte: de, data, valor, id_transferencia: id },
  ]

  it('Ordem → Poupança é «transferido»; Poupança → Ordem é reforço; o resto não conta', () => {
    const mapa = transferenciasPoupancaPorMes(
      [...credito(1, 2, 3_000), ...credito(1, 2, 1_000, '2026-10-20', 2), ...credito(2, 1, 500, '2026-10-21', 3), ...credito(1, 3, 9_999, '2026-10-22', 4)],
      contas,
    )
    expect(mapa).toEqual({ '10-2026|EUR': { transferido: 4_000, reforco: 500 } })
  })

  it('usa o plano gravado na transferência (mes_plano) em vez do mês da data', () => {
    const [debito, credito_] = credito(1, 2, 2_000, '2026-11-27', 7)
    const mapa = transferenciasPoupancaPorMes(
      [{ ...debito!, mes_plano: '12-2026' }, { ...credito_!, mes_plano: '12-2026' }, ...credito(1, 2, 1_000, '2026-11-05', 8)],
      contas,
    )
    expect(mapa).toEqual({
      '12-2026|EUR': { transferido: 2_000, reforco: 0 },
      '11-2026|EUR': { transferido: 1_000, reforco: 0 },
    })
  })

  it('o transferido conta no máximo o que o plano tem para poupar (total nunca negativo); o reforço soma', () => {
    // 1000 € → Poupança 30 % = 300 €.
    const calcular = (transferido: number, reforco = 0) =>
      calcularPlanos([plano('10-2026')], [perc('10-2026', 0.5, 0.2, 0.3)], [rend('10-2026', 100_000)], [], {
        '10-2026|EUR': { transferido, reforco },
      })['10-2026|EUR']!.categorias.find((c) => c.tipo === 'Poupanca')!

    expect(calcular(10_000)).toMatchObject({ transferido: 10_000, restante: 20_000 })
    expect(calcular(50_000)).toMatchObject({ transferido: 30_000, restante: 0 })
    expect(calcular(50_000, 5_000)).toMatchObject({ reforco: 5_000, orcado: 35_000, transferido: 35_000, restante: 0 })
    expect(calcular(0, 5_000)).toMatchObject({ reforco: 5_000, restante: 35_000 })
  })
})

describe('vários planos no mesmo mês, em moedas diferentes', () => {
  it('cada moeda tem o seu orçamento e a sobra só passa para o plano seguinte da mesma moeda', () => {
    const rendUsd = { ...rend('10-2026', 50_000), moeda: 'Dólar', sigla_da_moeda: 'USD' }
    const gastoUsd = { ...gasto('10-2026', 'Lazer', 1_000), moeda: 'Dólar', sigla_da_moeda: 'USD' }
    const r = calcularPlanos(
      [plano('10-2026'), plano('10-2026', 'USD'), plano('11-2026'), plano('11-2026', 'USD')],
      [
        perc('10-2026', 0.5, 0.3, 0.2),
        perc('11-2026', 0.5, 0.3, 0.2),
        perc('10-2026', 0.5, 0.3, 0.2, undefined, 'USD'),
        perc('11-2026', 0.5, 0.3, 0.2, undefined, 'USD'),
      ],
      [rend('10-2026', 100_000), rendUsd],
      [gastoUsd],
    )
    expect(r['10-2026|EUR']!.rendimentoRegistado).toBe(100_000)
    expect(r['10-2026|USD']!.rendimentoRegistado).toBe(50_000)
    expect(r['10-2026|USD']!.categorias.find((c) => c.tipo === 'Lazer')!.gasto).toBe(1_000)
    expect(r['10-2026|EUR']!.categorias.find((c) => c.tipo === 'Lazer')!.gasto).toBe(0)
    // Sobra EUR: 500 + 300 = 800 €; sobra USD: 250 + 150 − 10 = 390 $.
    expect(r['11-2026|EUR']!.rendimentoTransferido).toBe(80_000)
    expect(r['11-2026|USD']!.rendimentoTransferido).toBe(39_000)
  })
})

describe('distribuição do rendimento pelas percentagens', () => {
  it('a soma das categorias é sempre igual ao rendimento (sem cêntimo a mais)', () => {
    // 2087,49 + 1428,30 + 815,36 = 4331,15 € a 65 / 5 / 30 %.
    const partes = distribuirPorPercentagens(433115, [0.65, 0.05, 0.3])
    expect(partes).toEqual([281525, 21656, 129934])
    expect(partes.reduce((s, v) => s + v, 0)).toBe(433115)
  })

  it('nunca perde nem cria cêntimos', () => {
    for (let total = 0; total < 5000; total += 7) {
      for (const p of [[0.5, 0.3, 0.2], [0.65, 0.05, 0.3], [1 / 3, 1 / 3, 1 / 3], [0.555, 0.111, 0.334]]) {
        expect(distribuirPorPercentagens(total, p).reduce((s, v) => s + v, 0)).toBe(total)
      }
    }
  })
})
