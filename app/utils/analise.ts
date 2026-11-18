/**
 * Relatórios PDF de análise: tabelas simples (uma coluna de rótulo + colunas de
 * valores), geradas com o `pdf-lib`.
 */
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 48
const ALTURA_LINHA = 20
const TAMANHO = 9

export type ColunaAnalise = {
  rotulo: string
  chave: string
  alinharDireita?: boolean
  /** Largura relativa da coluna (1 por omissão). */
  peso?: number
}

export type LinhaAnalise = Record<string, string>

/** Nome do ficheiro PDF da análise, com a data atual. */
export function nomeAnalise(prefixo: string): string {
  return `analise-${prefixo}-${new Date().toISOString().slice(0, 10)}.pdf`
}

// Caracteres fora do Latin-1 que a codificação WinAnsi das fontes base aceita.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

/**
 * As fontes base do PDF (Helvetica) só codificam WinAnsi: os outros caracteres
 * (emojis, setas, ...) passam a «?» para o PDF não falhar. Os espaços especiais
 * dos números formatados (fino/sem quebra) passam a espaço normal.
 */
export function textoPdf(texto: string): string {
  return [...texto.replace(/[\u202f\u2009\u00a0]/g, ' ')]
    .map((c) => (c.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.has(c) ? c : '?'))
    .join('')
}

/** Corta o texto (com «…») para caber na largura indicada. */
function cortar(texto: string, fonte: PDFFont, largura: number): string {
  if (fonte.widthOfTextAtSize(texto, TAMANHO) <= largura) return texto
  let curto = texto
  while (curto.length > 1 && fonte.widthOfTextAtSize(`${curto}…`, TAMANHO) > largura) curto = curto.slice(0, -1)
  return `${curto}…`
}

/**
 * Gera um PDF com uma tabela simples: a primeira coluna à esquerda e as
 * restantes à direita (salvo `alinharDireita`). `linhas` são objetos cujas
 * chaves correspondem às colunas (valores já formatados como texto); um texto
 * que não caiba na coluna é cortado com «…». `subtitulo` aparece por baixo do
 * título, antes da data de geração.
 */
export async function gerarPdfAnalise(
  titulo: string,
  colunas: ColunaAnalise[],
  linhas: LinhaAnalise[],
  subtitulo?: string,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fonteNegrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const agora = new Date()
  const gerado = `Gerado em ${agora.toISOString().slice(0, 10)} às ${agora.toTimeString().slice(0, 5)}`

  const pesoTotal = colunas.reduce((soma, c) => soma + (c.peso ?? 1), 0)
  const larguras = colunas.map((c) => ((LARGURA - 2 * MARGEM) * (c.peso ?? 1)) / pesoTotal)
  const inicios = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((soma, l) => soma + l, 0))
  const ESPACO = 6 // entre colunas

  function desenhar(pagina: PDFPage, y: number, i: number, bruto: string, f: PDFFont) {
    const c = colunas[i]!
    const largura = larguras[i]! - (i < colunas.length - 1 ? ESPACO : 0)
    const texto = cortar(textoPdf(bruto), f, largura)
    const direita = c.alinharDireita ?? i > 0
    const x = direita ? inicios[i]! + largura - f.widthOfTextAtSize(texto, TAMANHO) : inicios[i]!
    pagina.drawText(texto, { x, y, size: TAMANHO, font: f })
  }

  function desenharCabecalho(pagina: PDFPage, y: number): number {
    if (colunas.every((c) => !c.rotulo)) return y
    for (const [i, c] of colunas.entries()) desenhar(pagina, y, i, c.rotulo, fonteNegrito)
    return y - ALTURA_LINHA
  }

  let pagina = pdfDoc.addPage([LARGURA, ALTURA])
  let y = ALTURA - MARGEM

  // Título e subtítulo (apenas na primeira página).
  pagina.drawText(textoPdf(titulo), { x: MARGEM, y, size: 16, font: fonteNegrito })
  y -= 20
  if (subtitulo) {
    pagina.drawText(textoPdf(subtitulo), { x: MARGEM, y, size: 10, font: fonte })
    y -= 16
  }
  pagina.drawText(gerado, { x: MARGEM, y, size: 8, font: fonte })
  y -= 26

  y = desenharCabecalho(pagina, y)

  for (const linha of linhas) {
    if (y < MARGEM + ALTURA_LINHA) {
      pagina = pdfDoc.addPage([LARGURA, ALTURA])
      y = desenharCabecalho(pagina, ALTURA - MARGEM)
    }
    // Linhas com `_negrito` (ex.: totais, títulos de secção) a negrito.
    const f = linha._negrito ? fonteNegrito : fonte
    for (const [i, c] of colunas.entries()) desenhar(pagina, y, i, linha[c.chave] ?? '', f)
    y -= ALTURA_LINHA
  }

  return await pdfDoc.save()
}
