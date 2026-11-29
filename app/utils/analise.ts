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

const ALTURA_SUBLINHA = 11 // entre as linhas de um texto quebrado

/**
 * Parte o texto em linhas que caibam na largura (por palavras; uma palavra mais
 * larga do que a coluna é partida por caracteres). Nunca corta com «…».
 */
export function quebrarTexto(texto: string, fonte: PDFFont, largura: number, tamanho = TAMANHO): string[] {
  const cabe = (t: string) => fonte.widthOfTextAtSize(t, tamanho) <= largura
  const linhas: string[] = []
  let atual = ''
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const junta = atual ? `${atual} ${palavra}` : palavra
    if (cabe(junta)) {
      atual = junta
      continue
    }
    if (atual) linhas.push(atual)
    let resto = palavra
    while (!cabe(resto)) {
      let n = resto.length - 1
      while (n > 1 && !cabe(resto.slice(0, n))) n--
      linhas.push(resto.slice(0, n))
      resto = resto.slice(n)
    }
    atual = resto
  }
  if (atual || !linhas.length) linhas.push(atual)
  return linhas
}

export type OpcoesPdfAnalise = {
  /** Textos (e títulos das colunas) que não cabem passam para a linha seguinte, sem «…». */
  quebrarLinhas?: boolean
}

/**
 * Gera um PDF com uma tabela simples: a primeira coluna à esquerda e as
 * restantes à direita (salvo `alinharDireita`). `linhas` são objetos cujas
 * chaves correspondem às colunas (valores já formatados como texto); um texto
 * que não caiba na coluna é cortado com «…» (ou, com `quebrarLinhas`, continua
 * na linha seguinte). `subtitulo` aparece por baixo do título, antes da data de
 * geração; título e subtítulo compridos passam para a linha seguinte.
 */
export async function gerarPdfAnalise(
  titulo: string,
  colunas: ColunaAnalise[],
  linhas: LinhaAnalise[],
  subtitulo?: string,
  opcoes: OpcoesPdfAnalise = {},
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

  const larguraUtil = (i: number) => larguras[i]! - (i < colunas.length - 1 ? ESPACO : 0)

  /** As linhas de texto de cada célula de uma linha da tabela. */
  function celulas(textos: string[], f: PDFFont): string[][] {
    return textos.map((bruto, i) => {
      const texto = textoPdf(bruto)
      return opcoes.quebrarLinhas ? quebrarTexto(texto, f, larguraUtil(i)) : [cortar(texto, f, larguraUtil(i))]
    })
  }

  /** Desenha uma linha da tabela (com o topo em `y`) e devolve o `y` seguinte. */
  function desenharLinha(pagina: PDFPage, y: number, partes: string[][], f: PDFFont): number {
    for (const [i, linhasCelula] of partes.entries()) {
      const direita = colunas[i]!.alinharDireita ?? i > 0
      for (const [k, texto] of linhasCelula.entries()) {
        const x = direita ? inicios[i]! + larguraUtil(i) - f.widthOfTextAtSize(texto, TAMANHO) : inicios[i]!
        pagina.drawText(texto, { x, y: y - k * ALTURA_SUBLINHA, size: TAMANHO, font: f })
      }
    }
    return y - alturaLinha(partes)
  }

  const alturaLinha = (partes: string[][]) =>
    ALTURA_LINHA + (Math.max(1, ...partes.map((p) => p.length)) - 1) * ALTURA_SUBLINHA

  const cabecalho = celulas(colunas.map((c) => c.rotulo), fonteNegrito)
  function desenharCabecalho(pagina: PDFPage, y: number): number {
    if (colunas.every((c) => !c.rotulo)) return y
    return desenharLinha(pagina, y, cabecalho, fonteNegrito)
  }

  let pagina = pdfDoc.addPage([LARGURA, ALTURA])
  let y = ALTURA - MARGEM
  const larguraPagina = LARGURA - 2 * MARGEM

  // Título e subtítulo (apenas na primeira página); compridos, quebram linha.
  for (const texto of quebrarTexto(textoPdf(titulo), fonteNegrito, larguraPagina, 16)) {
    pagina.drawText(texto, { x: MARGEM, y, size: 16, font: fonteNegrito })
    y -= 20
  }
  if (subtitulo) {
    for (const texto of quebrarTexto(textoPdf(subtitulo), fonte, larguraPagina, 10)) {
      pagina.drawText(texto, { x: MARGEM, y, size: 10, font: fonte })
      y -= 13
    }
    y -= 3
  }
  pagina.drawText(gerado, { x: MARGEM, y, size: 8, font: fonte })
  y -= 26

  y = desenharCabecalho(pagina, y)

  for (const linha of linhas) {
    // Linhas com `_negrito` (ex.: totais, títulos de secção) a negrito.
    const f = linha._negrito ? fonteNegrito : fonte
    const partes = celulas(colunas.map((c) => linha[c.chave] ?? ''), f)
    if (y - alturaLinha(partes) + ALTURA_LINHA < MARGEM + ALTURA_LINHA) {
      pagina = pdfDoc.addPage([LARGURA, ALTURA])
      y = desenharCabecalho(pagina, ALTURA - MARGEM)
    }
    y = desenharLinha(pagina, y, partes, f)
  }

  return await pdfDoc.save()
}
