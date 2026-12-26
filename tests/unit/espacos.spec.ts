import { describe, expect, it } from 'vitest'
import { espacosVisiveis, rotuloEspaco } from '../../app/utils/espacos'

const meu = { id: 1, nome: 'Espaço de Rui', papel: 'dono' as const, versao: 0, dono: 'Rui' }
const extra = { id: 4, nome: 'Casa', papel: 'dono' as const, versao: 2, dono: 'Rui' }
const daAna = { id: 2, nome: 'Espaço de Ana', papel: 'membro' as const, versao: 5, dono: 'Ana' }

const t = (chave: string, params?: Record<string, string>) =>
  chave === 'partilha.meusDados' ? 'Os meus dados' : `Dados de ${params?.nome}`

describe('espacosVisiveis', () => {
  it('esconde os próprios vazios quando há dados partilhados', () => {
    expect(espacosVisiveis([meu, daAna], 2).map((e) => e.id)).toEqual([2])
    expect(espacosVisiveis([{ ...meu, versao: 1 }, daAna], 2).map((e) => e.id)).toEqual([1, 2])
  })

  it('mantém o que está aberto e tudo o que é próprio sem partilhas', () => {
    expect(espacosVisiveis([meu, daAna], 1).map((e) => e.id)).toEqual([1, 2])
    expect(espacosVisiveis([meu, extra], 4).map((e) => e.id)).toEqual([1, 4])
  })
})

describe('rotuloEspaco', () => {
  it('diz de quem são os dados', () => {
    expect(rotuloEspaco(meu, [meu, daAna], t)).toBe('Os meus dados')
    expect(rotuloEspaco(daAna, [meu, daAna], t)).toBe('Dados de Ana')
    const semDono = { ...daAna, dono: undefined }
    expect(rotuloEspaco(semDono, [semDono], t)).toBe('Dados de Espaço de Ana')
  })

  it('distingue vários espaços do mesmo dono pelo nome', () => {
    const outroDaAna = { ...daAna, id: 7, nome: 'Férias' }
    expect(rotuloEspaco(extra, [meu, extra], t)).toBe('Os meus dados · Casa')
    expect(rotuloEspaco(outroDaAna, [daAna, outroDaAna], t)).toBe('Dados de Ana · Férias')
  })
})
