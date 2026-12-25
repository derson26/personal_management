import { describe, expect, it } from 'vitest'
import { espacoInicial } from '../../app/utils/espaco-inicial'

const pessoal = { id: 1, papel: 'dono' as const, versao: 3 }
const partilhado = { id: 2, papel: 'membro' as const, versao: 9 }
const outro = { id: 3, papel: 'membro' as const, versao: 1 }

describe('espacoInicial', () => {
  it('prefere o do dispositivo, depois o da conta', () => {
    expect(espacoInicial([pessoal, partilhado, outro], 1, 2)?.id).toBe(1)
    expect(espacoInicial([pessoal, partilhado, outro], null, 3)?.id).toBe(3)
    expect(espacoInicial([pessoal, partilhado], 99, 2)?.id).toBe(2)
  })

  it('sem escolha, abre o partilhado só se o pessoal nunca foi usado', () => {
    expect(espacoInicial([{ ...pessoal, versao: 0 }, partilhado], null, null)?.id).toBe(2)
    expect(espacoInicial([pessoal, partilhado], null, null)?.id).toBe(1)
    expect(espacoInicial([{ ...pessoal, versao: 0 }], null, null)?.id).toBe(1)
    expect(espacoInicial([], null, null)).toBeNull()
  })
})
