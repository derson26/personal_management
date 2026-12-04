import { describe, expect, it } from 'vitest'
import { arredondarTaxa, procurarCambio, taxaEntre } from '../../app/utils/cambios'

const taxas = [
  { id_taxa: 1, sigla_destino: 'EUR', sigla_moeda: 'USD', valor: 1.08, atualizado_em: '' },
  { id_taxa: 2, sigla_destino: 'EUR', sigla_moeda: 'STN', valor: 24.5, atualizado_em: '' },
]

describe('câmbios do utilizador', () => {
  it('encontra o câmbio no sentido guardado', () => {
    expect(procurarCambio(taxas, 'EUR', 'USD')).toMatchObject({ taxa: 1.08, invertida: false, linha: { id_taxa: 1 } })
  })
  it('encontra o câmbio no sentido inverso (1 ÷ valor)', () => {
    expect(procurarCambio(taxas, 'STN', 'EUR')).toMatchObject({ taxa: 0.040816, invertida: true, linha: { id_taxa: 2 } })
    expect(taxaEntre(taxas, 'USD', 'EUR')).toBe(arredondarTaxa(1 / 1.08))
  })
  it('sem câmbio, na mesma moeda ou sem lista devolve null', () => {
    expect(taxaEntre(taxas, 'USD', 'STN')).toBeNull()
    expect(taxaEntre(taxas, 'EUR', 'EUR')).toBeNull()
    expect(taxaEntre(null, 'EUR', 'USD')).toBeNull()
  })
})
