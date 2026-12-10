import { describe, expect, it } from 'vitest'
import { indicadoresGastos } from '../../app/utils/painel-gastos'
import type { Gasto } from '../../app/types/dominio'
import type { ResumoPlano } from '../../app/utils/plano'

const fmt = (c: number, s: string) => `${(c / 100).toFixed(2)} ${s}`
const gasto = (tipo_de_gasto: string, valor: number): Gasto =>
  ({ id_gasto: 1, mes_ano: '11-2026', id_conta: 1, sigla_da_moeda: 'EUR', tipo_de_gasto, subtipo: 'Outros', valor, descricao: 'x' }) as Gasto
const gastos = [gasto('Necessidade', 3000), gasto('Lazer', 1000)]
const resumo = {
  categorias: [
    { tipo: 'Necessidade', orcado: 5000, restante: 2000 },
    { tipo: 'Lazer', orcado: 800, restante: -200 },
    { tipo: 'Poupanca', orcado: 2000, restante: 2000 },
  ],
} as unknown as ResumoPlano

describe('indicadores compactos dos gastos (página Gastos)', () => {
  it('Total só com o n.º; sem Poupança se não houver gastos dela', () => {
    const cartoes = indicadoresGastos(gastos, 'EUR', fmt, null, true)
    expect(cartoes.map((c) => c.id)).toEqual(['total-gasto', 'necessidade', 'lazer'])
    expect(cartoes[0]!.linhas.map((l) => l.valor)).toEqual(['2'])
    expect(cartoes[1]!.linhas).toHaveLength(1)
  })

  it('com um plano: o disponível de cada categoria (com o tom)', () => {
    const [, nec, laz] = indicadoresGastos(gastos, 'EUR', fmt, resumo, true)
    expect(nec!.linhas).toHaveLength(2)
    expect(nec!.linhas[1]!.valor).toBe('20.00 EUR')
    expect(laz!.linhas[1]!.valor).toBe('-2.00 EUR')
    expect(laz!.linhas[1]!.tom).toBe('negativo')
  })

  it('sem compacto (Análise e PDF) continua com média, maior gasto, orçado e n.º', () => {
    const [total, nec] = indicadoresGastos(gastos, 'EUR', fmt, resumo)
    expect(total!.linhas).toHaveLength(3)
    expect(nec!.linhas).toHaveLength(4)
  })
})
