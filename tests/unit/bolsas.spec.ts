import { describe, expect, it } from 'vitest'
import {
  PAISES_BOLSAS,
  aoEscolherBolsa,
  aoEscolherPais,
  bolsasDoPais,
  codigosDaBolsa,
  nomePais,
  paisesPorRegiao,
  procurarPais,
} from '../../app/utils/bolsas'

describe('países e bolsas', () => {
  it('cada país aparece uma vez e todas as bolsas têm código (MIC de 4 letras)', () => {
    const nomes = PAISES_BOLSAS.map((p) => p.pais)
    expect(new Set(nomes).size).toBe(nomes.length)
    for (const p of PAISES_BOLSAS) {
      expect(p.bolsas.length).toBeGreaterThan(0)
      for (const b of p.bolsas) {
        expect(b.codigos.length).toBeGreaterThan(0)
        for (const c of b.codigos) expect(c.codigo).toMatch(/^[A-Z0-9]{4}$/)
      }
    }
  })

  it('procura o país sem olhar a acentos nem maiúsculas', () => {
    expect(procurarPais('japao')?.pais).toBe('Japão')
    expect(procurarPais(' ESTADOS UNIDOS ')?.pais).toBe('Estados Unidos')
    expect(procurarPais('EUA')).toBeUndefined()
    expect(procurarPais('')).toBeUndefined()
  })

  it('bolsas do país e códigos da bolsa', () => {
    expect(bolsasDoPais('Estados Unidos').map((b) => b.nome)).toEqual(['NYSE (Nova Iorque)', 'NASDAQ'])
    expect(codigosDaBolsa('Estados Unidos', 'NASDAQ').map((c) => c.codigo)).toEqual(['XNAS'])
    expect(codigosDaBolsa('Alemanha', 'Bolsa de Frankfurt (Deutsche Börse / Xetra)').map((c) => c.codigo)).toEqual(['XETR', 'XFRA', 'XGAT'])
    expect(codigosDaBolsa('Portugal', 'NASDAQ')).toEqual([])
    expect(bolsasDoPais('Andorra')).toEqual([])
    expect(codigosDaBolsa('Santa Lúcia', 'Eastern Caribbean Securities Exchange (ECSE)').map((c) => c.codigo)).toEqual(['XECS'])
    expect(aoEscolherPais('Granada', '', '')).toEqual({ bolsaNome: 'Eastern Caribbean Securities Exchange (ECSE)', bolsaCodigo: 'XECS' })
  })

  it('ao escolher o país: uma só bolsa e um só código ficam escolhidos; outra bolsa é limpa', () => {
    expect(aoEscolherPais('Portugal', '', '')).toEqual({ bolsaNome: 'Euronext Lisbon', bolsaCodigo: 'XLIS' })
    expect(aoEscolherPais('Estados Unidos', 'Euronext Lisbon', 'XLIS')).toEqual({ bolsaNome: '', bolsaCodigo: '' })
    expect(aoEscolherPais('Estados Unidos', 'NASDAQ', '')).toEqual({ bolsaNome: 'NASDAQ', bolsaCodigo: 'XNAS' })
    expect(aoEscolherPais('', 'NASDAQ', 'XNAS')).toEqual({ bolsaNome: '', bolsaCodigo: '' })
    expect(aoEscolherPais('Alemanha', '', '')).toEqual({ bolsaNome: 'Bolsa de Frankfurt (Deutsche Börse / Xetra)', bolsaCodigo: '' })
  })

  it('ao escolher a bolsa: o único código, o atual se for dela, ou vazio', () => {
    expect(aoEscolherBolsa('Estados Unidos', 'NYSE (Nova Iorque)', 'XNAS')).toBe('XNYS')
    const frankfurt = 'Bolsa de Frankfurt (Deutsche Börse / Xetra)'
    expect(aoEscolherBolsa('Alemanha', frankfurt, 'XFRA')).toBe('XFRA')
    expect(aoEscolherBolsa('Alemanha', frankfurt, 'XNAS')).toBe('')
    expect(aoEscolherBolsa('Alemanha', '', 'XFRA')).toBe('')
  })

  it('nome do país na língua da app e agrupado por região', () => {
    expect(nomePais('Alemanha', 'pt')).toBe('Alemanha')
    expect(nomePais('Alemanha', 'en')).toBe('Germany')
    expect(nomePais('EUA', 'en')).toBe('EUA')
    const grupos = paisesPorRegiao('pt')
    expect(grupos.map((g) => g.regiao)).toEqual(['europa', 'america', 'asia', 'africa'])
    expect(grupos.reduce((n, g) => n + g.paises.length, 0)).toBe(PAISES_BOLSAS.length)
    const europa = grupos[0]!.paises.map((p) => p.rotulo)
    expect(europa).toEqual([...europa].sort((a, b) => a.localeCompare(b, 'pt')))
  })
})
