/**
 * Relatórios PDF de análise: tabelas simples (uma coluna de rótulo + colunas de
 * valores), geradas com o `pdf-lib`.
 */
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 48
const ALTURA_LINHA = 20

export type ColunaAnalise = {
  rotulo: string
  chave: string
  alinharDireita?: boolean
}

export type LinhaAnalise = Record<string, string>

/** Nome do ficheiro PDF da análise, com a data atual. */
export function nomeAnalise(prefixo: string): string {
  return `analise-${prefixo}-${new Date().toISOString().slice(0, 10)}.pdf`
}

/**
 * Gera um PDF com uma tabela simples: a primeira coluna à esquerda e as
 * restantes à direita. `linhas` são objetos cujas chaves correspondem às
 * colunas (valores já formatados como texto).
 */
export async function gerarPdfAnalise(
  titulo: string,
  colunas: ColunaAnalise[],
  linhas: LinhaAnalise[],
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fonteNegrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const agora = new Date()
  const subtitulo = `Gerado em ${agora.toISOString().slice(0, 10)} às ${agora.toTimeString().slice(0, 5)}`

  const larguraColuna = (LARGURA - 2 * MARGEM) / colunas.length

  function xColuna(indice: number, texto: string, fonte: PDFFont, alinharDireita: boolean): number {
    const inicio = MARGEM + indice * larguraColuna
    return alinharDireita ? inicio + larguraColuna - fonte.widthOfTextAtSize(texto, 9) : inicio
  }

  function desenharCabecalho(pagina: PDFPage, y: number): number {
    for (let i = 0; i < colunas.length; i++) {
      const c = colunas[i]
      pagina.drawText(c.rotulo, {
        x: xColuna(i, c.rotulo, fonteNegrito, c.alinharDireita ?? i > 0),
        y,
        size: 9,
        font: fonteNegrito,
      })
    }
    return y - ALTURA_LINHA
  }

  let pagina = pdfDoc.addPage([LARGURA, ALTURA])
  let y = ALTURA - MARGEM

  // Título e subtítulo (apenas na primeira página).
  pagina.drawText(titulo, { x: MARGEM, y, size: 16, font: fonteNegrito })
  y -= 20
  pagina.drawText(subtitulo, { x: MARGEM, y, size: 8, font: fonte })
  y -= 26

  y = desenharCabecalho(pagina, y)

  for (const linha of linhas) {
    if (y < MARGEM + ALTURA_LINHA) {
      pagina = pdfDoc.addPage([LARGURA, ALTURA])
      y = desenharCabecalho(pagina, ALTURA - MARGEM)
    }

    for (let i = 0; i < colunas.length; i++) {
      const c = colunas[i]
      const texto = linha[c.chave] ?? ''
      pagina.drawText(texto, {
        x: xColuna(i, texto, fonte, c.alinharDireita ?? i > 0),
        y,
        size: 9,
        font: fonte,
      })
    }
    y -= ALTURA_LINHA
  }

  return await pdfDoc.save()
}
