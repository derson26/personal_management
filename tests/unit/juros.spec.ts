import { describe, expect, it } from 'vitest'
import { anoEmCurso, progressoAno, simularJurosCompostos } from '../../app/utils/juros'

describe('simularJurosCompostos', () => {
  it('acumula juros compostos', () => {
    const linhas = simularJurosCompostos(100000, [10, 10, 10], 10)
    expect(linhas.map((l) => l.acumulado)).toEqual([110000, 121000, 133100])
  })

  it('primeiro ano usa sempre a percentagem inicial', () => {
    const linhas = simularJurosCompostos(100000, [50, 10], 10)
    expect(linhas[0].taxa).toBe(10)
    expect(linhas[0].acumulado).toBe(110000)
  })

  it('mudar a taxa de um ano influencia os anos seguintes', () => {
    // ano 1 = 10% (fixo): 100000 -> 110000
    // ano 2 = 20%: 110000 -> 132000
    // ano 3 = 10%: 132000 -> 145200
    const linhas = simularJurosCompostos(100000, [10, 20, 10], 10)
    expect(linhas[1].acumulado).toBe(132000)
    expect(linhas[2].acumulado).toBe(145200)
  })

  it('taxa zero mantém o valor', () => {
    const linhas = simularJurosCompostos(100000, [0, 0], 0)
    expect(linhas[1].acumulado).toBe(100000)
  })

  it('taxa negativa reduz o valor', () => {
    const linhas = simularJurosCompostos(100000, [10, -10], 10)
    // ano 1 = 10% -> 110000; ano 2 = -10% -> 99000
    expect(linhas[1].acumulado).toBe(99000)
  })
})

describe('anoEmCurso', () => {
  // 2750751 -> ano 1: 3025826 -> ano 2: 3328409
  const linhas = simularJurosCompostos(2750751, [10, 10], 10)

  it('mostra o ano 1 e a variação desde o valor inicial', () => {
    expect(anoEmCurso(linhas, 2750751, 3023804)).toEqual({ indice: 0, inicio: 2750751, variacao: 273053 })
  })

  it('ao chegar ao acumulado passa ao ano seguinte com variação 0', () => {
    expect(anoEmCurso(linhas, 2750751, 3025826)).toEqual({ indice: 1, inicio: 3025826, variacao: 0 })
  })

  it('se o valor descer abaixo do início do ano volta ao anterior', () => {
    expect(anoEmCurso(linhas, 2750751, 3025825)).toMatchObject({ indice: 0, variacao: 275074 })
    expect(anoEmCurso(linhas, 2750751, 2700000)).toMatchObject({ indice: 0, variacao: -50751 })
  })

  it('alcançados todos os anos fica no último', () => {
    expect(anoEmCurso(linhas, 2750751, 3400000)).toMatchObject({ indice: 1, variacao: 3400000 - 3025826 })
  })

  it('sem linhas devolve null', () => {
    expect(anoEmCurso([], 100, 100)).toBeNull()
  })
})

describe('progressoAno', () => {
  it('vai de 0 (início do ano) a 1 (acumulado)', () => {
    expect(progressoAno(1000, 2000, 900)).toBe(0)
    expect(progressoAno(1000, 2000, 1000)).toBe(0)
    expect(progressoAno(1000, 2000, 1600)).toBeCloseTo(0.6)
    expect(progressoAno(1000, 2000, 2000)).toBe(1)
    expect(progressoAno(1000, 2000, 5000)).toBe(1)
  })
})
