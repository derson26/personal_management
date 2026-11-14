import { describe, expect, it } from 'vitest'
import {
  agruparContasPorTipo,
  calcularMovimentosProtegidos,
  ehContaInvestimento,
  IBAN_CARTEIRA,
  ibanVisivel,
} from '../../app/utils/dominio'
import type { Movimento } from '../../app/types/dominio'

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

describe('calcularMovimentosProtegidos', () => {
  function mov(
    id_movimento: number,
    id_conta: number,
    valor: number,
    data = '2026-10-15',
  ): Movimento {
    return {
      id_movimento,
      id_conta,
      valor,
      data,
      tipo_operacao: 'Depósito',
      descricao: '',
      saldo_apos: 0,
      criado_em: '',
      origem: null,
      origem_id: null,
      origem_investimento: 0,
    }
  }

  it('não protege um crédito quando o débito é noutra conta', () => {
    const protegidos = calcularMovimentosProtegidos([
      mov(1, 10, 1000), // crédito na conta 10
      mov(2, 20, -500), // débito na conta 20
    ])
    expect(protegidos.has(1)).toBe(false)
  })

  it('protege um crédito quando há débito posterior na mesma conta', () => {
    const protegidos = calcularMovimentosProtegidos([
      mov(1, 10, 1000),
      mov(2, 10, -500),
    ])
    expect(protegidos.has(1)).toBe(true)
  })

  it('uma transferência (saída) posterior na mesma conta também protege o crédito', () => {
    const protegidos = calcularMovimentosProtegidos([
      mov(1, 10, 1000, '2026-10-01'), // rendimento depositado
      mov(2, 10, -400, '2026-10-20'), // transferência bancária (saída)
    ])
    expect(protegidos.has(1)).toBe(true)
  })

  it('não protege quando o saldo foi reposto (net posterior >= 0)', () => {
    const protegidos = calcularMovimentosProtegidos([
      mov(1, 10, 1000),
      mov(2, 10, -500),
      mov(3, 10, 2000), // repõe o saldo
    ])
    expect(protegidos.has(1)).toBe(false)
    expect(protegidos.has(3)).toBe(false)
  })
})

describe('ibanVisivel', () => {
  it('a carteira física / bolso não mostra IBAN/ID; as outras contas sim', () => {
    expect(ibanVisivel({ tipo_de_conta: 'Carteira', iban_id: IBAN_CARTEIRA })).toBe('')
    expect(ibanVisivel({ tipo_de_conta: 'Carteira', iban_id: 'PT50 antigo' })).toBe('')
    expect(ibanVisivel({ tipo_de_conta: 'Ordem', iban_id: 'PT50' })).toBe('PT50')
  })
})
