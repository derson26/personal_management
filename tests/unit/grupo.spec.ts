import { describe, expect, it } from 'vitest'
import { obterCodigoGrupoDe, obterComponenteDe } from '../../server/lib/grupo'

describe('código de partilha do grupo', () => {
  it('devolve o próprio id quando não há pares', () => {
    expect(obterCodigoGrupoDe('A', [{ id: 'A', criado_em: '2026-01-01T00:00:00.000Z' }], [])).toBe('A')
  })

  it('devolve o dispositivo mais antigo do par', () => {
    const dispositivos = [
      { id: 'A', criado_em: '2026-01-01T00:00:00.000Z' },
      { id: 'B', criado_em: '2026-02-01T00:00:00.000Z' },
    ]
    expect(obterCodigoGrupoDe('B', dispositivos, [{ a: 'A', b: 'B' }])).toBe('A')
  })

  it('devolve o mais antigo num grupo em cadeia (A-B, B-C)', () => {
    const dispositivos = [
      { id: 'A', criado_em: '2026-01-01T00:00:00.000Z' },
      { id: 'B', criado_em: '2026-02-01T00:00:00.000Z' },
      { id: 'C', criado_em: '2026-03-01T00:00:00.000Z' },
    ]
    const arestas = [
      { a: 'A', b: 'B' },
      { a: 'B', b: 'C' },
    ]
    // A partir de C (o mais recente) deve descobrir o componente inteiro.
    expect(obterCodigoGrupoDe('C', dispositivos, arestas)).toBe('A')
  })

  it('desempata pelo id quando o criado_em é igual', () => {
    const dispositivos = [
      { id: 'B', criado_em: '2026-01-01T00:00:00.000Z' },
      { id: 'A', criado_em: '2026-01-01T00:00:00.000Z' },
    ]
    expect(obterCodigoGrupoDe('B', dispositivos, [{ a: 'A', b: 'B' }])).toBe('A')
  })

  it('devolve o id quando não está na lista de dispositivos', () => {
    expect(obterCodigoGrupoDe('X', [], [])).toBe('X')
  })
})

describe('componente conexo (grupo) para emparelhamento transitivo', () => {
  it('devolve apenas o próprio id sem arestas', () => {
    expect([...obterComponenteDe('A', [])]).toEqual(['A'])
  })

  it('descobre todo o componente em cadeia (A-B, B-C)', () => {
    const arestas = [
      { a: 'A', b: 'B' },
      { a: 'B', b: 'C' },
    ]
    expect([...obterComponenteDe('C', arestas)].sort()).toEqual(['A', 'B', 'C'])
  })

  it('descobre todo o componente em estrela (A-B, A-C)', () => {
    const arestas = [
      { a: 'A', b: 'B' },
      { a: 'A', b: 'C' },
    ]
    expect([...obterComponenteDe('B', arestas)].sort()).toEqual(['A', 'B', 'C'])
  })

  it('não mistura componentes separados', () => {
    const arestas = [
      { a: 'A', b: 'B' },
      { a: 'C', b: 'D' },
    ]
    expect([...obterComponenteDe('A', arestas)].sort()).toEqual(['A', 'B'])
  })
})
