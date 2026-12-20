import { describe, expect, it } from 'vitest'
import { separarNome } from '../../app/utils/nomes'

describe('separarNome', () => {
  it('separa o nome próprio do apelido', () => {
    expect(separarNome('Derson Ussuale')).toEqual({ nome: 'Derson', apelido: 'Ussuale' })
    expect(separarNome('  Ana  Maria   Costa ')).toEqual({ nome: 'Ana', apelido: 'Maria Costa' })
  })
  it('sem apelido ou sem nome fica vazio', () => {
    expect(separarNome('Mario')).toEqual({ nome: 'Mario', apelido: '' })
    expect(separarNome('')).toEqual({ nome: '', apelido: '' })
    expect(separarNome(null)).toEqual({ nome: '', apelido: '' })
  })
})
