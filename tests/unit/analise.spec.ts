import { describe, expect, it } from 'vitest'
import { gerarPdfAnalise } from '../../app/utils/analise'

describe('análise PDF (gerarPdfAnalise)', () => {
  const colunas = [
    { rotulo: 'Plano', chave: 'plano' },
    { rotulo: 'Total', chave: 'total', alinharDireita: true },
  ]

  it('gera um PDF válido com linhas', async () => {
    const bytes = await gerarPdfAnalise('Análise de Rendimentos', colunas, [
      { plano: 'Outubro 2026', total: '1 000,00 EUR' },
      { plano: 'Total', total: '1 000,00 EUR' },
    ])

    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(500)
  })

  it('gera um PDF válido mesmo sem linhas', async () => {
    const bytes = await gerarPdfAnalise('Análise vazia', colunas, [])
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })
})
