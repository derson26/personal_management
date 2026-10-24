import { describe, expect, it } from 'vitest'
import { simularJurosCompostos } from '../../app/utils/juros'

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
