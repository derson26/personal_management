import { describe, expect, it } from 'vitest'
import { mensagens } from '../../app/i18n'
import { FICHA_TECNICA, rotuloTecnologia, textoCenario, tituloCenario } from '../../app/utils/ficha-tecnica'

describe('ficha técnica', () => {
  it('cada cenário tem título, descrição (nas 4 línguas) e tecnologias', () => {
    expect(new Set(FICHA_TECNICA.map((c) => c.id)).size).toBe(FICHA_TECNICA.length)
    for (const cenario of FICHA_TECNICA) {
      expect(cenario.tecnologias.length).toBeGreaterThan(0)
      for (const textos of Object.values(mensagens)) {
        expect(textos[tituloCenario(cenario)]).toBeTruthy()
        expect(textos[textoCenario(cenario)]).toBeTruthy()
      }
    }
  })

  it('mostra a versão principal dos pacotes', () => {
    expect(rotuloTecnologia({ nome: 'Vue', pacote: 'vue' })).toMatch(/^Vue \d+$/)
    expect(rotuloTecnologia({ nome: 'WebRTC' })).toBe('WebRTC')
  })
})
