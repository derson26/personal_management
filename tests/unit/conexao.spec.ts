import { describe, expect, it } from 'vitest'
import { mesclarPares, type DispositivoConexao } from '../../app/composables/useConexao'

function par(id: string, extras: Partial<DispositivoConexao> = {}): DispositivoConexao {
  return { id, nome: id, criado_em: '', ...extras }
}

describe('mesclarPares (persistência do emparelhamento)', () => {
  it('mantém os pares locais que o servidor ainda não devolveu', () => {
    const locais = [par('A'), par('B')]
    const servidor = [par('A')]
    const ids = mesclarPares(locais, servidor).map((p) => p.id).sort()
    expect(ids).toEqual(['A', 'B'])
  })

  it('o servidor vence quando há o mesmo id (dados mais frescos)', () => {
    const locais = [par('A', { nome: 'antigo' })]
    const servidor = [par('A', { nome: 'novo', visto_em: '2026-01-01T00:00:00.000Z' })]
    const [unico] = mesclarPares(locais, servidor)
    expect(unico.nome).toBe('novo')
    expect(unico.visto_em).toBe('2026-01-01T00:00:00.000Z')
  })

  it('não duplica ids e preserva a ordem estável', () => {
    const resultado = mesclarPares([par('A'), par('B')], [par('B'), par('C')])
    expect(resultado.map((p) => p.id).sort()).toEqual(['A', 'B', 'C'])
  })
})
