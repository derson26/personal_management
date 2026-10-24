import { describe, expect, it } from 'vitest'
import { agruparContasPorTipo, ehContaInvestimento } from '../../app/utils/dominio'

describe('ehContaInvestimento', () => {
  it('tipo Investimento é investimento', () => {
    expect(ehContaInvestimento({ tipo_de_conta: 'Investimento' })).toBe(true)
  })

  it('Poupança Investimento é investimento', () => {
    expect(
      ehContaInvestimento({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Investimento' }),
    ).toBe(true)
  })

  it('Poupança Normal não é investimento', () => {
    expect(
      ehContaInvestimento({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal' }),
    ).toBe(false)
  })

  it('Ordem não é investimento', () => {
    expect(ehContaInvestimento({ tipo_de_conta: 'Ordem' })).toBe(false)
  })
})

describe('agruparContasPorTipo', () => {
  it('agrupa na ordem de apresentação', () => {
    const grupos = agruparContasPorTipo([
      { tipo_de_conta: 'Investimento' },
      { tipo_de_conta: 'Ordem' },
      { tipo_de_conta: 'Poupança' },
    ])
    expect(grupos.map((g) => g.tipo)).toEqual(['Ordem', 'Poupança', 'Investimento'])
  })

  it('trata lista vazia/null', () => {
    expect(agruparContasPorTipo(null)).toEqual([])
    expect(agruparContasPorTipo([])).toEqual([])
  })

  it('mantém tipos fora da ordem no fim', () => {
    const grupos = agruparContasPorTipo([{ tipo_de_conta: 'Desconhecido' }])
    expect(grupos.map((g) => g.tipo)).toEqual(['Desconhecido'])
  })
})
