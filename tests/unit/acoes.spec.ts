import { describe, expect, it } from 'vitest'
import { converterParaConta, filtrarAcoes, moedaDaAcao, ordenarAcoes, resumoCarteira, setaVariacao, textoBolsa, textoVariacaoPreco, variacaoPreco } from '../../app/utils/acoes'

const base = { isin: null, estrategia: null, tipo: 'Ação' }
const acoes = [
  { ...base, id_posicao: 1, nome: 'zeta', ticker: 'Z', pais: 'Portugal', bolsa_nome: 'Euronext Lisboa', bolsa_codigo: 'XLIS' },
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
  it('pesquisa pelo país e pela bolsa (nome ou código)', () => {
    expect(filtrarAcoes(acoes, 'portugal').map((a) => a.id_posicao)).toEqual([1])
    expect(filtrarAcoes(acoes, 'euronext').map((a) => a.id_posicao)).toEqual([1])
    expect(filtrarAcoes(acoes, 'xlis').map((a) => a.id_posicao)).toEqual([1])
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

describe('resumoCarteira / setaVariacao', () => {
  it('carteira de investimento, valor atual e a variação entre os dois', () => {
    expect(resumoCarteira({ valor_investido: 100000, valor_atual: 112550 })).toEqual({
      investido: 100000,
      atual: 112550,
      variacao: { valor: 12550, percentagem: 12.55 },
    })
    expect(resumoCarteira({ valor_investido: 200000, valor_atual: 150000 }).variacao).toEqual({ valor: -50000, percentagem: -25 })
  })

  it('sem carteira de investimento não há percentagem', () => {
    expect(resumoCarteira({ valor_investido: 0, valor_atual: 5000 }).variacao).toEqual({ valor: 5000, percentagem: null })
    expect(resumoCarteira({ valor_investido: null, valor_atual: null })).toEqual({ investido: 0, atual: 0, variacao: { valor: 0, percentagem: null } })
  })

  it('setas', () => {
    expect([setaVariacao(5), setaVariacao(-1), setaVariacao(0)]).toEqual(['↑', '↓', '→'])
  })
})

describe('textoBolsa', () => {
  it('junta o nome e o código da bolsa, ou mostra o que houver', () => {
    expect(textoBolsa({ bolsa_nome: 'NASDAQ', bolsa_codigo: 'XNAS' })).toBe('NASDAQ (XNAS)')
    expect(textoBolsa({ bolsa_nome: 'NASDAQ', bolsa_codigo: null })).toBe('NASDAQ')
    expect(textoBolsa({ bolsa_nome: ' ', bolsa_codigo: 'XNAS' })).toBe('XNAS')
    expect(textoBolsa({})).toBe('')
  })
})
