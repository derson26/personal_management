import { describe, expect, it } from 'vitest'
import { paginar } from '../../app/utils/paginacao'

describe('paginar', () => {
  const itens = [1, 2, 3, 4, 5, 6, 7]
  it('devolve a página pedida', () => {
    expect(paginar(itens, 1, 3)).toEqual([1, 2, 3])
    expect(paginar(itens, 3, 3)).toEqual([7])
  })
  it('com 0 por página devolve todos', () => {
    expect(paginar(itens, 2, 0)).toEqual(itens)
  })
  it('página fora dos limites devolve vazio (e página < 1 conta como 1)', () => {
    expect(paginar(itens, 4, 3)).toEqual([])
    expect(paginar(itens, 0, 3)).toEqual([1, 2, 3])
  })
})
