/**
 * Relatórios PDF de análise: tabelas simples (uma coluna de rótulo + colunas de
 * valores), geradas com o `pdf-lib`.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 48
const ALTURA_LINHA = 20
const TAMANHO = 9
/** Margem interior das células (as tabelas têm bordas). */
const PAD = 4
/** Do topo da célula até à linha de base da primeira linha de texto. */
const TOPO_TEXTO = 13
const COR_BORDA = rgb(0.6, 0.63, 0.68)
const COR_CABECALHO = rgb(0.92, 0.93, 0.95)

export type ColunaAnalise = {
  rotulo: string
  chave: string
  alinharDireita?: boolean
  /** Largura relativa da coluna (1 por omissão). */
  peso?: number
}

export type LinhaAnalise = Record<string, string>

/**
 * Setas de direção no início do texto de uma célula («↑ +5,00 €»): as fontes base
 * não as têm, por isso são desenhadas como um triângulo (verde a subir, vermelho a
 * descer, cinzento sem variação) antes do texto.
 */
const SETAS = { '↑': 'sobe', '↓': 'desce', '→': 'igual' } as const
type Seta = (typeof SETAS)[keyof typeof SETAS]
const LARGURA_SETA = 9
const COR_SETA = { sobe: rgb(0.09, 0.6, 0.3), desce: rgb(0.8, 0.15, 0.15), igual: rgb(0.45, 0.47, 0.5) }

/** Separa a seta inicial («↑ », «↓ », «→ ») do resto do texto da célula. */
export function separarSeta(texto: string): { seta: Seta | null; texto: string } {
  const primeiro = texto.charAt(0) as keyof typeof SETAS
  if (primeiro in SETAS) return { seta: SETAS[primeiro], texto: texto.slice(1).trimStart() }
  return { seta: null, texto }
}

/** Nome do ficheiro PDF da análise, com a data atual. */
export function nomeAnalise(prefixo: string): string {
  return `analise-${prefixo}-${new Date().toISOString().slice(0, 10)}.pdf`
}

// Caracteres fora do Latin-1 que a codificação WinAnsi das fontes base aceita.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

/**
 * As fontes base do PDF (Helvetica) só codificam WinAnsi: os outros caracteres
 * (emojis, setas, ...) passam a «?» para o PDF não falhar («≈» passa a «~»). Os espaços especiais
 * dos números formatados (fino/sem quebra) passam a espaço normal.
 */
export function textoPdf(texto: string): string {
  // «≈» (preços convertidos, «(≈ 360,00 €)») não existe em WinAnsi: passa a «~».
  return [...texto.replace(/[\u202f\u2009\u00a0]/g, ' ').replace(/≈/g, '~')]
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

/** Outra tabela, com título próprio, desenhada a seguir à principal. */
export type SeccaoPdfAnalise = { titulo: string; colunas: ColunaAnalise[]; linhas: LinhaAnalise[] }

export type OpcoesPdfAnalise = {
  /** Textos (e títulos das colunas) que não cabem passam para a linha seguinte, sem «…». */
  quebrarLinhas?: boolean
  /** Tabelas extra (ex.: o detalhe de cada registo), por baixo da principal. */
  seccoes?: SeccaoPdfAnalise[]
  /** A4 na horizontal (tabelas com muitas colunas). */
  paisagem?: boolean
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

  const [LARGURA_P, ALTURA_P] = opcoes.paisagem ? [ALTURA, LARGURA] : [LARGURA, ALTURA]
  const larguraPagina = LARGURA_P - 2 * MARGEM

  let pagina = pdfDoc.addPage([LARGURA_P, ALTURA_P])
  let y = ALTURA_P - MARGEM

  /** Desenha uma tabela a partir de `y` (com o cabeçalho repetido em cada página nova). */
  function desenharTabela(colunasT: ColunaAnalise[], linhasT: LinhaAnalise[]) {
    const pesoTotal = colunasT.reduce((soma, c) => soma + (c.peso ?? 1), 0)
    const larguras = colunasT.map((c) => (larguraPagina * (c.peso ?? 1)) / pesoTotal)
    const inicios = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((soma, l) => soma + l, 0))
    const larguraUtil = (i: number) => larguras[i]! - 2 * PAD

    /** Seta de cada célula de cada linha preparada por `celulas` (ver `SETAS`). */
    const setasDe = new WeakMap<string[][], (Seta | null)[]>()

    /** As linhas de texto de cada célula de uma linha da tabela. */
    const celulas = (textos: string[], f: PDFFont): string[][] => {
      const setas: (Seta | null)[] = []
      const partes = textos.map((bruto, i) => {
        const { seta, texto: semSeta } = separarSeta(bruto)
        setas.push(seta)
        const texto = textoPdf(semSeta)
        const largura = larguraUtil(i) - (seta ? LARGURA_SETA : 0)
        return opcoes.quebrarLinhas ? quebrarTexto(texto, f, largura) : [cortar(texto, f, largura)]
      })
      setasDe.set(partes, setas)
      return partes
    }

    /** Triângulo da seta com o lado esquerdo em `x`, ao meio da linha de texto `yTexto`. */
    function desenharSeta(seta: Seta, x: number, yTexto: number) {
      // Coordenadas SVG (y para baixo) a partir da origem (x, meio da letra).
      const caminho = {
        sobe: 'M 0 3 L 6 3 L 3 -3 Z',
        desce: 'M 0 -3 L 6 -3 L 3 3 Z',
        igual: 'M 0 -3 L 0 3 L 6 0 Z',
      }[seta]
      pagina.drawSvgPath(caminho, { x, y: yTexto + 3, color: COR_SETA[seta] })
    }

    const alturaLinha = (partes: string[][]) =>
      ALTURA_LINHA + (Math.max(1, ...partes.map((p) => p.length)) - 1) * ALTURA_SUBLINHA

    /**
     * Desenha uma linha da tabela (com o topo em `y`), com as bordas de cada
     * célula, e devolve o `y` seguinte. As linhas vazias (espaçadores antes dos
     * totais) não têm bordas; o cabeçalho tem fundo cinzento.
     */
    function desenharLinha(yLinha: number, partes: string[][], f: PDFFont, cabecalho = false): number {
      const setasLinha = setasDe.get(partes) ?? []
      const altura = alturaLinha(partes)
      const vazia = partes.every((p) => p.every((texto) => !texto))
      if (!vazia) {
        for (const i of partes.keys()) {
          pagina.drawRectangle({
            x: inicios[i]!,
            y: yLinha - altura,
            width: larguras[i]!,
            height: altura,
            borderColor: COR_BORDA,
            borderWidth: 0.5,
            ...(cabecalho ? { color: COR_CABECALHO } : {}),
          })
        }
      }
      for (const [i, linhasCelula] of partes.entries()) {
        const direita = colunasT[i]!.alinharDireita ?? i > 0
        const seta = setasLinha[i] ?? null
        const recuo = seta ? LARGURA_SETA : 0
        for (const [k, texto] of linhasCelula.entries()) {
          const x = direita
            ? inicios[i]! + larguras[i]! - PAD - f.widthOfTextAtSize(texto, TAMANHO)
            : inicios[i]! + PAD + recuo
          const yTexto = yLinha - TOPO_TEXTO - k * ALTURA_SUBLINHA
          // A seta fica antes da primeira linha do texto.
          if (seta && k === 0) desenharSeta(seta, x - LARGURA_SETA, yTexto)
          pagina.drawText(texto, { x, y: yTexto, size: TAMANHO, font: f })
        }
      }
      return yLinha - altura
    }

    const cabecalho = celulas(colunasT.map((c) => c.rotulo), fonteNegrito)
    const temCabecalho = colunasT.some((c) => c.rotulo)
    const novaPagina = () => {
      pagina = pdfDoc.addPage([LARGURA_P, ALTURA_P])
      y = ALTURA_P - MARGEM
      if (temCabecalho) y = desenharLinha(y, cabecalho, fonteNegrito, true)
    }

    if (temCabecalho) {
      if (y - alturaLinha(cabecalho) < MARGEM + ALTURA_LINHA) novaPagina()
      else y = desenharLinha(y, cabecalho, fonteNegrito, true)
    }
    for (const linha of linhasT) {
      // Linhas com `_negrito` (ex.: totais, títulos de secção) a negrito.
      const f = linha._negrito ? fonteNegrito : fonte
      const partes = celulas(colunasT.map((c) => linha[c.chave] ?? ''), f)
      if (y - alturaLinha(partes) + ALTURA_LINHA < MARGEM + ALTURA_LINHA) novaPagina()
      y = desenharLinha(y, partes, f)
    }
  }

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

  y += TOPO_TEXTO - 4
  desenharTabela(colunas, linhas)

  for (const seccao of opcoes.seccoes ?? []) {
    // Título da secção (com espaço antes); se não couber com uma linha, nova página.
    y -= 26
    if (y < MARGEM + 3 * ALTURA_LINHA) {
      pagina = pdfDoc.addPage([LARGURA_P, ALTURA_P])
      y = ALTURA_P - MARGEM
    }
    for (const texto of quebrarTexto(textoPdf(seccao.titulo), fonteNegrito, larguraPagina, 12)) {
      pagina.drawText(texto, { x: MARGEM, y, size: 12, font: fonteNegrito })
      y -= 16
    }
    y += TOPO_TEXTO - 10
    desenharTabela(seccao.colunas, seccao.linhas)
  }

  return await pdfDoc.save()
}
