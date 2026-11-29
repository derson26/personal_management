import { describe, expect, it } from 'vitest'
import { gerarPdfAnalise, quebrarTexto } from '../../app/utils/analise'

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

describe('quebrarTexto (PDF sem «…»)', () => {
  it('parte por palavras sem perder texto e cada linha cabe na largura', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const fonte = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
    const texto = 'GTIM GOOD TIMES RESTAURANTS INC Retail-Restaurants'
    const linhas = quebrarTexto(texto, fonte, 80)
    expect(linhas.length).toBeGreaterThan(1)
    expect(linhas.join(' ')).toBe(texto)
    for (const l of linhas) expect(fonte.widthOfTextAtSize(l, 9)).toBeLessThanOrEqual(80)
    expect(linhas.join('')).not.toContain('…')
  })

  it('parte uma palavra mais larga do que a coluna', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const fonte = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
    const linhas = quebrarTexto('Vitamins&Nutritional-Supplements', fonte, 50)
    expect(linhas.join('')).toBe('Vitamins&Nutritional-Supplements')
    for (const l of linhas) expect(fonte.widthOfTextAtSize(l, 9)).toBeLessThanOrEqual(50)
  })

  it('gera o PDF com quebrarLinhas (várias páginas)', async () => {
    const linhas = Array.from({ length: 60 }, (_, i) => ({ nome: `ATIVO ${i} COM UM NOME MUITO COMPRIDO MESMO`, total: '1' }))
    const bytes = await gerarPdfAnalise(
      'Ações inseridas - CORRETORA COM UM NOME BASTANTE COMPRIDO PARA PARTIR A LINHA DO TÍTULO',
      [{ rotulo: 'Nome do ativo', chave: 'nome', peso: 1 }, { rotulo: 'Quantidade (unidades)', chave: 'total', peso: 0.3 }],
      linhas,
      undefined,
      { quebrarLinhas: true },
    )
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })
})
