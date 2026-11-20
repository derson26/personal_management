import { describe, expect, it } from 'vitest'
import { lerNumero, paraCentimos } from '../../app/utils/formato'

describe('lerNumero (vírgula ou ponto)', () => {
  it.each([
    ['1,25', 1.25],
    ['1.25', 1.25],
    ['30,625', 30.625],
    ['  24,5 ', 24.5],
    ['1 234,56', 1234.56],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234.567', 1234567],
    ['-3,5', -3.5],
    [',5', 0.5],
    ['10,', 10],
    ['10 €', 10],
    ['10 EUR', 10],
    [7, 7],
  ])('%s → %s', (texto, numero) => {
    expect(lerNumero(texto)).toBe(numero)
  })

  it.each(['', '   ', 'abc', '1,2.3,4', '--1', '1-2', null, undefined])('%s → null', (texto) => {
    expect(lerNumero(texto as string)).toBeNull()
  })

  it('paraCentimos usa a mesma leitura', () => {
    expect(paraCentimos('1.234,56')).toBe(123456)
    expect(paraCentimos('1413,95')).toBe(141395)
    expect(paraCentimos('0,1')).toBe(10)
    expect(paraCentimos('x')).toBe(0)
    expect(paraCentimos(null)).toBe(0)
  })
})
