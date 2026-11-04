import { describe, expect, it } from 'vitest'
import { calcularPlanos, planoMaisRecente } from '../../app/utils/plano'
import type { Gasto, PercentagensPlano, Plano, Rendimento } from '../../app/types/dominio'

const plano = (mes_ano: string): Plano => ({ mes_ano, moeda: 'Euro', sigla_da_moeda: 'EUR', estado: 'Ativo' })
const perc = (mes_ano: string, n: number, l: number, p: number, reforco = { n: 0, l: 0, p: 0 }): PercentagensPlano => ({
  id_percentagem_plano: 1,
  mes_ano,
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
    expect(r['10-2026']!.rendimentoTransferido).toBe(0)
    expect(r['10-2026']!.sobraTransferivel).toBe(10_000)
    const nov = r['11-2026']!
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
    expect(r['11-2026']!.rendimentoTransferido).toBe(10_000)
    expect(r['11-2026']!.rendimentoTotal).toBe(110_000)
    expect(r['11-2026']!.categorias[0]!.base).toBe(55_000)
  })

  it('uma categoria a negativo não reduz a outra (só entram sobras positivas)', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026')],
      [perc('10-2026', 0.5, 0.5, 0), perc('11-2026', 1, 0, 0)],
      [rend('10-2026', 10_000)],
      [gasto('10-2026', 'Lazer', 7_000)],
    )
    // N sobra 5000; L fica a -2000 → transfere só 5000.
    expect(r['11-2026']!.rendimentoTransferido).toBe(5_000)
  })

  it('a sobra de Poupança não transita', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026')],
      [perc('10-2026', 0, 0, 1), perc('11-2026', 1, 0, 0)],
      [rend('10-2026', 10_000)],
      [],
    )
    expect(r['11-2026']!.rendimentoTransferido).toBe(0)
  })

  it('o reforço conta para a sobra e a cadeia continua pelos planos seguintes', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026'), plano('12-2026')],
      [perc('10-2026', 1, 0, 0, { n: 500, l: 0, p: 0 }), perc('11-2026', 0.5, 0.5, 0), perc('12-2026', 1, 0, 0)],
      [rend('10-2026', 1_000)],
      [],
    )
    expect(r['11-2026']!.rendimentoTransferido).toBe(1_500)
    expect(r['12-2026']!.rendimentoTransferido).toBe(1_500)
  })

  it('um plano sem percentagens não distribui nem passa nada ao seguinte', () => {
    const r = calcularPlanos(
      [plano('10-2026'), plano('11-2026'), plano('12-2026')],
      [perc('10-2026', 1, 0, 0), perc('12-2026', 1, 0, 0)],
      [rend('10-2026', 1_000)],
      [],
    )
    expect(r['11-2026']!.rendimentoTransferido).toBe(1_000)
    expect(r['11-2026']!.categorias).toEqual([])
    expect(r['12-2026']!.rendimentoTransferido).toBe(0)
  })

  it('identifica o plano mais recente', () => {
    expect(planoMaisRecente([plano('12-2025'), plano('01-2026'), plano('11-2025')])?.mes_ano).toBe('01-2026')
  })
})
