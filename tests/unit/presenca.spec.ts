import { describe, expect, it } from 'vitest'
import { estaOnline, LIMIAR_PRESENCA_MS } from '../../app/composables/useConexao'

describe('presença (online/offline)', () => {
  it('considera online um dispositivo visto dentro do limiar', () => {
    const par = { id: 'A', nome: 'X', criado_em: '', visto_em: new Date(Date.now() - 1000).toISOString() }
    expect(estaOnline(par)).toBe(true)
  })

  it('considera offline um dispositivo visto há mais tempo que o limiar', () => {
    const par = {
      id: 'A',
      nome: 'X',
      criado_em: '',
      visto_em: new Date(Date.now() - LIMIAR_PRESENCA_MS - 1000).toISOString(),
    }
    expect(estaOnline(par)).toBe(false)
  })

  it('considera offline um dispositivo sem visto_em', () => {
    expect(estaOnline({ id: 'A', nome: 'X', criado_em: '' })).toBe(false)
  })

  it('considera offline um visto_em inválido', () => {
    expect(estaOnline({ id: 'A', nome: 'X', criado_em: '', visto_em: 'inválido' })).toBe(false)
  })
})
