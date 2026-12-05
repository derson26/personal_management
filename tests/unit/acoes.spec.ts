import { describe, expect, it } from 'vitest'
import { converterParaConta, filtrarAcoes, moedaDaAcao, ordenarAcoes, setaVariacao, textoVariacaoPreco, totaisAcoes, variacaoPreco } from '../../app/utils/acoes'

const base = { isin: null, estrategia: null, tipo: 'Ação' }
const acoes = [
  { ...base, id_posicao: 1, nome: 'zeta', ticker: 'Z' },
  { ...base, id_posicao: 2, nome: 'Água', ticker: 'A', tipo: 'ETF', isin: 'IE00B4L5Y983', estrategia: 'Manter' },
  { ...base, id_posicao: 3, nome: null, ticker: 'MSFT', estrategia: 'Acumular' },
  { ...base, id_posicao: 4, nome: 'apple', ticker: 'AAPL', tipo: 'Obrigação', capitalizacao: 'Mega Cap' },
]

describe('ordenarAcoes', () => {
  it('ordena pelo nome (ou ticker), sem maiúsculas nem acentos', () => {
    expect(ordenarAcoes(acoes).map((a) => a.id_posicao)).toEqual([2, 4, 3, 1])
  })
})

describe('filtrarAcoes', () => {
  it('sem texto devolve todas', () => {
    expect(filtrarAcoes(acoes, '  ')).toHaveLength(4)
  })
  it('pesquisa pelo nome do ativo (parte ou todo; ticker nas antigas)', () => {
    expect(filtrarAcoes(acoes, 'agua').map((a) => a.id_posicao)).toEqual([2])
    expect(filtrarAcoes(acoes, 'PL').map((a) => a.id_posicao)).toEqual([4])
    expect(filtrarAcoes(acoes, 'msf').map((a) => a.id_posicao)).toEqual([3])
  })
  it('pesquisa pelo ISIN', () => {
    expect(filtrarAcoes(acoes, 'ie00b4').map((a) => a.id_posicao)).toEqual([2])
  })
  it('pesquisa pela estratégia, também traduzida', () => {
    expect(filtrarAcoes(acoes, 'acumular').map((a) => a.id_posicao)).toEqual([3])
    const traduzir = (e: string | null) => (e === 'Manter' ? 'Hold' : 'Accumulate')
    expect(filtrarAcoes(acoes, 'hold', traduzir).map((a) => a.id_posicao)).toEqual([2])
  })
  it('pesquisa pela capitalização', () => {
    expect(filtrarAcoes(acoes, 'mega').map((a) => a.id_posicao)).toEqual([4])
  })
  it('não pesquisa pelo tipo de produto', () => {
    expect(filtrarAcoes(acoes, 'etf')).toHaveLength(0)
  })
})

describe('moeda da ação', () => {
  it('usa a moeda da conta nas ações antigas', () => {
    expect(moedaDaAcao({ sigla_da_moeda: null }, 'EUR')).toBe('EUR')
    expect(moedaDaAcao({ sigla_da_moeda: 'USD' }, 'EUR')).toBe('USD')
  })
  it('converte para a moeda da conta com a taxa manual', () => {
    expect(converterParaConta(15025, 0.92)).toBe(13823)
    expect(converterParaConta(15025, null)).toBeNull()
    expect(converterParaConta(null, 0.92)).toBeNull()
    expect(converterParaConta(100, 0)).toBeNull()
  })
})

describe('variacaoPreco / textoVariacaoPreco', () => {
  it('último − médio por unidade, em cêntimos e %', () => {
    expect(variacaoPreco(15025, 17010)).toEqual({ valor: 1985, percentagem: 13.21 })
    expect(variacaoPreco(10000, 9000)).toEqual({ valor: -1000, percentagem: -10 })
    expect(variacaoPreco(10000, 10000)).toEqual({ valor: 0, percentagem: 0 })
  })

  it('sem um dos preços não há variação; com preço médio 0 não há %', () => {
    expect(variacaoPreco(null, 17010)).toBeNull()
    expect(variacaoPreco(15025, null)).toBeNull()
    expect(variacaoPreco(0, 500)).toEqual({ valor: 500, percentagem: null })
  })

  it('texto com sinal, moeda e %', () => {
    const nb = (s: string) => s.replace(/\s/g, ' ')
    expect(nb(textoVariacaoPreco(variacaoPreco(15025, 17010), 'EUR'))).toBe('+19,85 € (+13,21%)')
    expect(nb(textoVariacaoPreco(variacaoPreco(10000, 9000), 'EUR'))).toBe('-10,00 € (-10%)')
    expect(nb(textoVariacaoPreco(variacaoPreco(0, 500), 'EUR'))).toBe('+5,00 €')
    expect(textoVariacaoPreco(null, 'EUR')).toBe('—')
  })
})

describe('totaisAcoes / setaVariacao', () => {
  const p = (quantidade: number, preco_medio: number | null, preco_ultimo: number | null, sigla_da_moeda: string | null = null, taxa_cambio: number | null = null) =>
    ({ quantidade, preco_medio, preco_ultimo, sigla_da_moeda, taxa_cambio })

  it('soma preço × quantidade e a variação das ações com os dois preços', () => {
    // 10 × 150,25 = 1502,50 → 10 × 170,10 = 1701,00; 2 × 100 = 200 → 2 × 90 = 180
    const t = totaisAcoes([p(10, 15025, 17010), p(2, 10000, 9000)], 'EUR')
    expect(t.medio).toBe(170250)
    expect(t.ultimo).toBe(188100)
    expect(t.variacao).toEqual({ valor: 17850, percentagem: 10.48 })
    expect(t.semCambio).toBe(0)
  })

  it('ações só com um dos preços entram no total desse preço, não na variação', () => {
    const t = totaisAcoes([p(1, 10000, 11000), p(3, 5000, null), p(2, null, 700)], 'EUR')
    expect(t.medio).toBe(25000)
    expect(t.ultimo).toBe(12400)
    expect(t.variacao).toEqual({ valor: 1000, percentagem: 10 })
  })

  it('converte para a moeda da conta e deixa de fora as ações sem taxa', () => {
    const t = totaisAcoes([p(10, 10000, 12000, 'USD', 0.9), p(1, 5000, 6000, 'GBP', null), p(1, 1000, 1000, 'EUR')], 'EUR')
    expect(t.medio).toBe(90000 + 1000)
    expect(t.ultimo).toBe(108000 + 1000)
    expect(t.variacao).toEqual({ valor: 18000, percentagem: 19.78 })
    expect(t.semCambio).toBe(1)
  })

  it('sem preços não há variação', () => {
    expect(totaisAcoes([p(5, null, null)], 'EUR')).toEqual({ medio: 0, ultimo: 0, variacao: null, semCambio: 0 })
  })

  it('setas', () => {
    expect([setaVariacao(5), setaVariacao(-1), setaVariacao(0)]).toEqual(['↑', '↓', '→'])
  })
})
