import { describe, expect, it } from 'vitest'
import { indicadoresRendimentos, type Reparticao, type RendimentosDoPlano } from '../../app/utils/painel-rendimentos'

const fmt = (c: number, s: string) => `${(c / 100).toFixed(2)} ${s}`
const plano = (registados: number, transferido = 0, reforco = 0): RendimentosDoPlano => ({
  mes_ano: '11-2026',
  nome: 'Novembro',
  n: 1,
  registados,
  transferido,
  reforco,
  total: registados + transferido + reforco,
})
const reparticao: Reparticao = {
  Necessidade: { registado: 5000, transferido: 0, reforco: 0, total: 5000 },
  Lazer: { registado: 3000, transferido: 0, reforco: 0, total: 3000 },
  Poupanca: { registado: 2000, transferido: 0, reforco: 0, total: 2000 },
}

describe('indicadores compactos dos rendimentos (página Rendimentos)', () => {
  it('só registados: o total não repete a composição, as categorias só têm a %', () => {
    const [total, ...cats] = indicadoresRendimentos([plano(10000)], reparticao, 'EUR', fmt, null, true)
    expect(total!.valor).toBe('100.00 EUR')
    expect(total!.linhas.map((l) => l.valor)).toEqual(['1'])
    expect(cats.map((c) => c.linhas.length)).toEqual([1, 1, 1])
    expect(cats[0]!.linhas[0]!.valor).toContain('50')
  })

  it('com transferido: mostra só as partes que não são zero', () => {
    const [total] = indicadoresRendimentos([plano(10000, 1600)], reparticao, 'EUR', fmt, null, true)
    expect(total!.linhas.map((l) => l.valor)).toEqual(['1', '100.00 EUR', '16.00 EUR'])
  })

  it('sem compacto (Análise e PDF) continua com todas as linhas', () => {
    const [total, nec, , poup] = indicadoresRendimentos([plano(10000)], reparticao, 'EUR', fmt, null)
    expect(total!.linhas).toHaveLength(4)
    expect(nec!.linhas).toHaveLength(4)
    expect(poup!.linhas).toHaveLength(3)
  })
})
