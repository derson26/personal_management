import { describe, expect, it } from 'vitest'
import type { PercentagensPlano, Plano, Rendimento } from '../../app/types/dominio'
import { composicaoPorCategoria, partesParaCartao, reparticaoPorCategoria } from '../../app/utils/painel-rendimentos'

const plano = (mes_ano: string): Plano => ({ mes_ano, sigla_da_moeda: 'EUR', id_plano: `${mes_ano}|EUR` } as Plano)
const perc = (mes_ano: string, reforco_necessidade = 0, reforco_lazer = 0): PercentagensPlano =>
  ({ mes_ano, sigla_da_moeda: 'EUR', percentagem_necessidade: 0.65, percentagem_lazer: 0.2, percentagem_poupanca: 0.15, reforco_necessidade, reforco_lazer } as PercentagensPlano)
const rend = (valor: number, descricao: string, extra: Partial<Rendimento> = {}): Rendimento =>
  ({ id_rendimento: 1, mes_ano: '12-2026', id_conta: 1, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_rendimento: 'Salario', valor, descricao, data: null, ...extra } as Rendimento)
const fmt = (c: number, s: string) => `${(c / 100).toFixed(2)} ${s}`

describe('composição de Necessidades, Lazer e Poupança (cartões dos rendimentos)', () => {
  const rendimentos = [rend(150000, 'Salário'), rend(5000, 'Prémio', { tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer' })]
  const planos = [plano('12-2026')]
  const percentagens = [perc('12-2026', 2000, 0)]
  const transferidos = { '12-2026': 120064 }

  it('as partes somam o total da repartição', () => {
    const comp = composicaoPorCategoria(rendimentos, planos, percentagens, 'EUR', '12-2026', transferidos)
    const rep = reparticaoPorCategoria(rendimentos, planos, percentagens, 'EUR', '12-2026', transferidos)
    for (const cat of ['Necessidade', 'Lazer', 'Poupanca'] as const) {
      expect(comp[cat].reduce((s, p) => s + p.valor, 0)).toBe(rep[cat].total)
    }
  })

  it('transferido primeiro, depois os registados, «Por Categoria» e reforço', () => {
    const comp = composicaoPorCategoria(rendimentos, planos, percentagens, 'EUR', '12-2026', transferidos)
    expect(comp.Necessidade.map((p) => p.tipo)).toEqual(['transferido', 'registado', 'reforco'])
    expect(comp.Lazer.map((p) => p.tipo)).toEqual(['transferido', 'registado', 'categoria'])
    expect(comp.Poupanca.map((p) => p.tipo)).toEqual(['transferido', 'registado'])
    expect(comp.Necessidade[0]!.valor).toBe(78042)
  })

  it('texto do cartão: «65% de 1200.64 EUR (Plano anterior)» — 780.42 EUR', () => {
    const comp = composicaoPorCategoria(rendimentos, planos, percentagens, 'EUR', '12-2026', transferidos)
    const [primeira, , reforco] = partesParaCartao(comp.Necessidade, 'EUR', fmt, false)
    expect(primeira).toEqual({ percentagem: '65%', base: '1200.64 EUR', origem: 'Plano anterior', valor: '780.42 EUR' })
    expect(reforco).toEqual({ origem: 'Reforço do plano', valor: '20.00 EUR' })
    const [comMes] = partesParaCartao(comp.Necessidade, 'EUR', fmt, true)
    expect(comMes!.origem).toBe('Plano anterior · Dezembro 2026')
  })
})
