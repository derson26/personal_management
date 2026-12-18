/**
 * PDF em formato de painel (dashboard), partilhado pelos relatórios das contas:
 * Backup › Relatório de Saldos Bancários, `/contas` (Resumo por categoria),
 * Painel › Analisar › Contas, Análise das contas e Análise integrada.
 *
 * Banda de cabeçalho (título, subtítulo, data), secções com título e barra de cor,
 * cartões com borda (indicadores e contas), tabelas com bordas e rodapé com
 * «Página X de Y». Os textos passam por `textoPdf` (só WinAnsi) e nunca são
 * cortados com «…» (passam para a linha seguinte).
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { PDFFont, PDFPage, RGB } from 'pdf-lib'
import type { Conta } from '~/types/dominio'
import { quebrarTexto, separarSeta, textoPdf, type Seta } from '~/utils/analise'
import { ehContaInvestimento, ibanVisivel } from '~/utils/dominio'
import { corDoTipoHex, type Tom } from '~/utils/painel-contas'

const A4_LARGURA = 595.28
const A4_ALTURA = 841.89
const MARGEM = 40
const LIMITE_INFERIOR = MARGEM + 28 // espaço do rodapé
const RAIO = 5

export const COR_PRIMARIA = rgb(0.11, 0.2, 0.34)
export const COR_TEXTO = rgb(0.13, 0.15, 0.19)
export const COR_SUAVE = rgb(0.42, 0.46, 0.52)
export const COR_POSITIVO = rgb(0.09, 0.5, 0.27)
export const COR_NEGATIVO = rgb(0.75, 0.16, 0.16)
const COR_BORDA = rgb(0.78, 0.8, 0.84)
const COR_FUNDO = rgb(0.96, 0.97, 0.98)
const COR_BRANCO = rgb(1, 1, 1)
const COR_BANDA_TEXTO = rgb(0.8, 0.85, 0.92)
const COR_AVISO_FUNDO = rgb(1, 0.97, 0.9)
const COR_AVISO_BORDA = rgb(0.9, 0.7, 0.3)

/** «#rrggbb» -> cor do pdf-lib. */
export function hexParaRgb(hex: string): RGB {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Cor de um tipo de conta (faixa dos cartões e marca nas tabelas), a mesma do ecrã. */
export function corDoTipo(tipo: string): RGB {
  return hexParaRgb(corDoTipoHex(tipo))
}

/** Cor de um tom (`painel-contas.ts`): verde, vermelho ou a cor do texto. */
export function corDoTom(tom: Tom): RGB {
  return tom === 'positivo' ? COR_POSITIVO : tom === 'negativo' ? COR_NEGATIVO : COR_TEXTO
}

/** Cor de um valor: vermelho quando negativo. */
export function corDoValor(centimos: number): RGB {
  return centimos < 0 ? COR_NEGATIVO : COR_TEXTO
}

/** Cor de uma variação: verde a subir, vermelho a descer, cinzento sem variação. */
export function corDaVariacao(centimos: number): RGB {
  return centimos > 0 ? COR_POSITIVO : centimos < 0 ? COR_NEGATIVO : COR_SUAVE
}

/** "AAAA-MM-DD" -> "dd/mm/aaaa". */
function formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-')
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data
}

/** Caminho SVG de um retângulo com cantos arredondados (origem no canto superior esquerdo). */
function caminhoArredondado(w: number, h: number, r = RAIO): string {
  return (
    `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} ` +
    `H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`
  )
}

/** Cartão de indicador: rótulo, valor em destaque e linhas «rótulo … valor» por baixo. */
export type CartaoIndicador = {
  rotulo: string
  /** Texto curto à direita do rótulo, a verde (ex.: «Plano Dezembro 65%»). */
  selo?: string
  valor: string
  corValor?: RGB
  linhas?: { rotulo: string; valor: string; cor?: RGB }[]
}

export type ColunaPainel = { titulo: string; peso?: number; direita?: boolean }

export type LinhaPainel = {
  /**
   * Textos das células. Um texto que comece por «↑», «↓» ou «→» leva a seta
   * desenhada como triângulo (verde, vermelho, cinzento): as fontes não têm setas.
   * Uma linha com todas as células vazias é só espaço (sem bordas).
   */
  celulas: string[]
  /** Linha de total (fundo cinzento e negrito). */
  total?: boolean
  /** Bolinha de cor antes do texto da primeira coluna (ex.: tipo de conta). */
  marca?: RGB
  /** Cor do texto de cada célula (índice da coluna). */
  cores?: Record<number, RGB>
}

/** Textos dos cartões das contas. */
export type RotulosConta = {
  saldo: string
  carteira: string
  valorAtual: string
  variacao: string
  total: string
}

export const ROTULOS_CONTA_PT: RotulosConta = {
  saldo: 'Saldo',
  carteira: 'Carteira de Investimento',
  valorAtual: 'Valor Atual da Carteira',
  variacao: 'Variação da carteira',
  total: 'Total (saldo + valor atual)',
}

export type GrupoContas = { titulo: string; cor?: RGB; contas: Conta[] }

/** Gráfico de barras horizontais: um grupo por linha, uma ou mais barras em cada. */
export type GrupoBarras = { rotulo: string; barras: { valor: number; cor: RGB; texto: string }[] }
/** Fatia do gráfico circular (donut), com a legenda à direita. */
export type FatiaCircular = { nome: string; valor: number; cor: RGB; texto: string }
/** Série da legenda de um gráfico. */
export type LegendaGrafico = { nome: string; cor: RGB }

export type OpcoesPainel = {
  subtitulo?: string
  /** Texto à direita na banda do cabeçalho (ex.: «12 contas»). */
  direita?: string
  /** Formata cêntimos na moeda indicada (só usado nos cartões das contas). */
  formatar?: (centimos: number, sigla: string) => string
  /** A4 na horizontal (tabelas com muitas colunas). */
  paisagem?: boolean
}

/** Construtor de um PDF em formato de painel. */
export type PdfPainel = {
  /** Título de secção; `reservar` garante esse espaço por baixo (o título nunca fica sozinho no fim da página). */
  seccao: (titulo: string, cor?: RGB, reservar?: number) => void
  indicadores: (cartoes: CartaoIndicador[]) => void
  /** Um só cartão: o Total em cima e as categorias por baixo, em colunas. */
  indicadorUnico: (principal: CartaoIndicador, partes: CartaoIndicador[]) => void
  /** Tabela com bordas; sem `titulo` não tem título de secção e, com todos os títulos das colunas vazios, não tem cabeçalho. */
  tabela: (titulo: string, colunas: ColunaPainel[], linhas: LinhaPainel[]) => void
  contas: (grupos: GrupoContas[], rotulos?: RotulosConta) => void
  aviso: (texto: string) => void
  vazio: (texto: string) => void
  /** Texto corrido (ex.: o resumo no topo de um relatório). */
  paragrafo: (texto: string) => void
  /** Gráfico de barras horizontais (valores ≥ 0; a escala é a maior barra). */
  barras: (grupos: GrupoBarras[], legenda?: LegendaGrafico[]) => void
  /** Gráfico circular (donut) com o total ao centro e a legenda à direita. */
  circular: (fatias: FatiaCircular[], centro?: { valor: string; rotulo: string }) => void
  /** Barra de progresso (0–1) com textos à esquerda e à direita por cima. */
  progresso: (fracao: number, esquerda: string, direita: string, cor?: RGB) => void
  guardar: () => Promise<Uint8Array>
}

export async function criarPdfPainel(titulo: string, opcoes: OpcoesPainel): Promise<PdfPainel> {
  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const negrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  pdfDoc.setTitle(textoPdf(titulo))
  const fmt = opcoes.formatar ?? ((centimos: number, sigla: string) => `${(centimos / 100).toFixed(2)} ${sigla}`)
  const [LARGURA, ALTURA] = opcoes.paisagem ? [A4_ALTURA, A4_LARGURA] : [A4_LARGURA, A4_ALTURA]
  const LARGURA_UTIL = LARGURA - 2 * MARGEM

  const agora = new Date()
  const gerado = `Gerado em ${formatarData(agora.toISOString().slice(0, 10))} às ${agora.toTimeString().slice(0, 5)}`

  let pagina!: PDFPage
  let y = 0

  function texto(t: string, x: number, yy: number, tamanho: number, f: PDFFont = fonte, cor: RGB = COR_TEXTO) {
    pagina.drawText(textoPdf(t), { x, y: yy, size: tamanho, font: f, color: cor })
  }
  function textoDireita(t: string, xDireita: number, yy: number, tamanho: number, f: PDFFont = fonte, cor: RGB = COR_TEXTO) {
    const limpo = textoPdf(t)
    pagina.drawText(limpo, { x: xDireita - f.widthOfTextAtSize(limpo, tamanho), y: yy, size: tamanho, font: f, color: cor })
  }
  /** Maior tamanho de letra (até `max`) com que o texto cabe na largura. */
  function tamanhoQueCabe(t: string, f: PDFFont, largura: number, max: number, min = 8): number {
    let tamanho = max
    while (tamanho > min && f.widthOfTextAtSize(textoPdf(t), tamanho) > largura) tamanho -= 0.5
    return tamanho
  }
  function cartao(x: number, topo: number, w: number, h: number, fundo: RGB = COR_BRANCO, faixa?: RGB, borda: RGB = COR_BORDA) {
    pagina.drawSvgPath(caminhoArredondado(w, h), { x, y: topo, color: fundo })
    if (faixa) {
      const r = RAIO
      pagina.drawSvgPath(`M ${r} 0 H 5 V ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: topo, color: faixa })
    }
    pagina.drawSvgPath(caminhoArredondado(w, h), { x, y: topo, borderColor: borda, borderWidth: 0.8 })
  }

  // Cabeçalho da primeira página: o título e o subtítulo quebram se forem compridos.
  const larguraTitulo = LARGURA_UTIL - (opcoes.direita ? negrito.widthOfTextAtSize(textoPdf(opcoes.direita), 11) + 20 : 0)
  const linhasTitulo = quebrarTexto(textoPdf(titulo), negrito, larguraTitulo, 20)
  const linhasSub = opcoes.subtitulo ? quebrarTexto(textoPdf(opcoes.subtitulo), fonte, LARGURA_UTIL, 10) : []

  function novaPagina(primeira = false) {
    pagina = pdfDoc.addPage([LARGURA, ALTURA])
    if (primeira) {
      const altura = 34 + linhasTitulo.length * 24 + linhasSub.length * 13 + 16
      pagina.drawRectangle({ x: 0, y: ALTURA - altura, width: LARGURA, height: altura, color: COR_PRIMARIA })
      let yy = ALTURA - 40
      for (const l of linhasTitulo) {
        texto(l, MARGEM, yy, 20, negrito, COR_BRANCO)
        yy -= 24
      }
      if (opcoes.direita) textoDireita(opcoes.direita, LARGURA - MARGEM, ALTURA - 40, 11, negrito, COR_BRANCO)
      for (const l of linhasSub) {
        texto(l, MARGEM, yy + 4, 10, fonte, COR_BRANCO)
        yy -= 13
      }
      texto(gerado, MARGEM, yy - 2, 8.5, fonte, COR_BANDA_TEXTO)
      y = ALTURA - altura - 24
    } else {
      pagina.drawRectangle({ x: 0, y: ALTURA - 40, width: LARGURA, height: 40, color: COR_PRIMARIA })
      const curto = linhasTitulo.join(' ')
      texto(curto, MARGEM, ALTURA - 25, tamanhoQueCabe(curto, negrito, LARGURA_UTIL - 150, 11, 7), negrito, COR_BRANCO)
      textoDireita(gerado, LARGURA - MARGEM, ALTURA - 25, 8, fonte, COR_BANDA_TEXTO)
      y = ALTURA - 40 - 24
    }
  }

  /** Garante espaço para `altura` pontos; senão passa para uma página nova (true). */
  function garantir(altura: number): boolean {
    if (y - altura >= LIMITE_INFERIOR) return false
    novaPagina()
    return true
  }

  function seccao(t: string, cor: RGB = COR_PRIMARIA, reservar = 0) {
    garantir(40 + Math.min(reservar, ALTURA - 200))
    pagina.drawRectangle({ x: MARGEM, y: y - 2, width: 3, height: 13, color: cor })
    texto(t, MARGEM + 9, y, 10.5, negrito, COR_PRIMARIA)
    y -= 16
  }

  /**
   * Um só cartão a toda a largura: o `principal` (o Total: rótulo, valor e as
   * linhas lado a lado) em cima e, por baixo de um traço, as `partes` (as
   * categorias) em colunas separadas por traços verticais — cada uma com o
   * rótulo à esquerda e o valor à direita, o selo e as suas linhas. O mesmo
   * desenho de `PainelIndicadores compacto` no ecrã.
   */
  function indicadorUnico(principal: CartaoIndicador, partes: CartaoIndicador[]) {
    const w = LARGURA_UTIL
    const dentro = MARGEM + 12
    const direita = MARGEM + w - 12
    const larguraDentro = w - 24
    const linhasPrincipal = principal.linhas ?? []
    const hPrincipal = 52 + (linhasPrincipal.length ? 16 : 0)
    const porLinha = Math.min(3, Math.max(1, partes.length))
    const larguraParte = larguraDentro / porLinha
    const temSelo = partes.some((p) => p.selo)
    const nLinhas = Math.max(0, ...partes.map((p) => p.linhas?.length ?? 0))
    const hParte = 22 + (temSelo ? 11 : 0) + (nLinhas ? 8 + nLinhas * 11 : 0)
    const nFilas = Math.ceil(partes.length / porLinha)
    const h = hPrincipal + (partes.length ? 6 + nFilas * hParte : 0) + 4
    garantir(h + 8)
    cartao(MARGEM, y, w, h)
    pagina.drawRectangle({ x: MARGEM + RAIO, y: y - 3, width: w - 2 * RAIO, height: 3, color: COR_PRIMARIA })

    texto(quebrarTexto(textoPdf(principal.rotulo.toUpperCase()), negrito, larguraDentro, 8)[0] ?? '', dentro, y - 20, 8, negrito, COR_SUAVE)
    texto(principal.valor, dentro, y - 42, tamanhoQueCabe(principal.valor, negrito, larguraDentro, 17, 9), negrito, principal.corValor ?? COR_TEXTO)
    if (linhasPrincipal.length) {
      pagina.drawLine({ start: { x: dentro, y: y - 52 }, end: { x: direita, y: y - 52 }, thickness: 0.5, color: COR_BORDA })
      // As linhas do Total lado a lado: «rótulo valor», em colunas iguais.
      const larguraCol = larguraDentro / linhasPrincipal.length
      linhasPrincipal.forEach((l, k) => {
        const x = dentro + k * larguraCol
        const tamanho = 7.5
        const larguraValor = negrito.widthOfTextAtSize(textoPdf(l.valor), tamanho)
        const tamanhoRotulo = tamanhoQueCabe(l.rotulo, fonte, larguraCol - larguraValor - 12, 7.5, 5.5)
        texto(l.rotulo, x, y - 63, tamanhoRotulo, fonte, COR_SUAVE)
        const xValor = x + fonte.widthOfTextAtSize(textoPdf(l.rotulo), tamanhoRotulo) + 4
        texto(l.valor, xValor, y - 63, tamanhoQueCabe(l.valor, negrito, larguraCol - (xValor - x) - 6, 7.5, 5.5), negrito, l.cor ?? COR_TEXTO)
      })
    }

    if (partes.length) {
      const topo = y - hPrincipal - 2
      pagina.drawLine({ start: { x: dentro, y: topo }, end: { x: direita, y: topo }, thickness: 0.5, color: COR_BORDA })
      partes.forEach((p, i) => {
        const fila = Math.floor(i / porLinha)
        const coluna = i % porLinha
        const yTopo = topo - fila * hParte
        const x0 = dentro + coluna * larguraParte
        const esquerda = x0 + (coluna ? 10 : 0)
        const fim = x0 + larguraParte - (coluna < porLinha - 1 ? 10 : 0)
        const largura = fim - esquerda
        if (coluna) {
          pagina.drawLine({ start: { x: x0, y: yTopo - 6 }, end: { x: x0, y: yTopo - hParte + 4 }, thickness: 0.5, color: COR_BORDA })
        }
        const tamanhoValor = tamanhoQueCabe(p.valor, negrito, largura * 0.6, 11, 7)
        const larguraValor = negrito.widthOfTextAtSize(textoPdf(p.valor), tamanhoValor)
        const rotulo = quebrarTexto(textoPdf(p.rotulo.toUpperCase()), negrito, largura - larguraValor - 8, 7.5)[0] ?? ''
        texto(rotulo, esquerda, yTopo - 18, 7.5, negrito, COR_SUAVE)
        textoDireita(p.valor, fim, yTopo - 18, tamanhoValor, negrito, p.corValor ?? COR_TEXTO)
        let yy = yTopo - 18
        if (p.selo) {
          yy -= 11
          texto(p.selo, esquerda, yy, tamanhoQueCabe(p.selo, negrito, largura, 7.5, 5.5), negrito, COR_POSITIVO)
        }
        if (p.linhas?.length) {
          yy -= 6
          pagina.drawLine({ start: { x: esquerda, y: yy }, end: { x: fim, y: yy }, thickness: 0.4, color: COR_BORDA })
          p.linhas.forEach((l) => {
            yy -= 11
            const tv = tamanhoQueCabe(l.valor, negrito, largura * 0.55, 7.5, 5.5)
            const lv = negrito.widthOfTextAtSize(textoPdf(l.valor), tv)
            texto(l.rotulo, esquerda, yy, tamanhoQueCabe(l.rotulo, fonte, largura - lv - 6, 7.5, 5.5), fonte, COR_SUAVE)
            textoDireita(l.valor, fim, yy, tv, negrito, l.cor ?? COR_TEXTO)
          })
        }
      })
    }
    y -= h + 20
  }

  function indicadores(cartoes: CartaoIndicador[]) {
    if (!cartoes.length) return
    // 4 cartões: 2 por linha (2 × 2), para nenhum ficar sozinho.
    const porLinha = cartoes.length === 4 ? 2 : Math.min(3, cartoes.length)
    const espaco = 12
    const w = (LARGURA_UTIL - espaco * (porLinha - 1)) / porLinha
    const nLinhas = Math.max(0, ...cartoes.map((c) => c.linhas?.length ?? 0))
    const h = 52 + (nLinhas ? 12 + nLinhas * 11 : 0)
    for (let i = 0; i < cartoes.length; i += porLinha) {
      garantir(h + 8)
      cartoes.slice(i, i + porLinha).forEach((c, j) => {
        const x = MARGEM + j * (w + espaco)
        cartao(x, y, w, h)
        pagina.drawRectangle({ x: x + RAIO, y: y - 3, width: w - 2 * RAIO, height: 3, color: COR_PRIMARIA })
        const dentro = x + 12
        const direita = x + w - 12
        let larguraSelo = 0
        if (c.selo) {
          const tamanhoSelo = tamanhoQueCabe(c.selo, negrito, (w - 24) * 0.6, 8, 5.5)
          larguraSelo = negrito.widthOfTextAtSize(textoPdf(c.selo), tamanhoSelo) + 8
          textoDireita(c.selo, direita, y - 20, tamanhoSelo, negrito, COR_POSITIVO)
        }
        const rotulo = quebrarTexto(textoPdf(c.rotulo.toUpperCase()), negrito, w - 24 - larguraSelo, 8)[0] ?? ''
        texto(rotulo, dentro, y - 20, 8, negrito, COR_SUAVE)
        texto(c.valor, dentro, y - 42, tamanhoQueCabe(c.valor, negrito, w - 24, 17, 9), negrito, c.corValor ?? COR_TEXTO)
        if (c.linhas?.length) {
          pagina.drawLine({ start: { x: dentro, y: y - 52 }, end: { x: direita, y: y - 52 }, thickness: 0.5, color: COR_BORDA })
          c.linhas.forEach((l, k) => {
            const yy = y - 64 - k * 11
            const tamanhoValor = tamanhoQueCabe(l.valor, negrito, (w - 24) * 0.55, 7.5, 5.5)
            const larguraValor = negrito.widthOfTextAtSize(textoPdf(l.valor), tamanhoValor)
            texto(l.rotulo, dentro, yy, tamanhoQueCabe(l.rotulo, fonte, w - 30 - larguraValor, 7.5, 5.5), fonte, COR_SUAVE)
            textoDireita(l.valor, direita, yy, tamanhoValor, negrito, l.cor ?? COR_TEXTO)
          })
        }
      })
      y -= h + 12
    }
    y -= 8
  }

  /** Triângulo da seta com o lado esquerdo em `x`, ao meio da letra da linha de base `yy`. */
  function seta(tipo: Seta, x: number, yy: number) {
    const caminho = { sobe: 'M 0 3 L 6 3 L 3 -3 Z', desce: 'M 0 -3 L 6 -3 L 3 3 Z', igual: 'M 0 -3 L 0 3 L 6 0 Z' }[tipo]
    const cor = { sobe: COR_POSITIVO, desce: COR_NEGATIVO, igual: COR_SUAVE }[tipo]
    pagina.drawSvgPath(caminho, { x, y: yy + 3, color: cor })
  }

  function tabela(titulo: string, colunas: ColunaPainel[], linhas: LinhaPainel[]) {
    const pesoTotal = colunas.reduce((s, c) => s + (c.peso ?? 1), 0)
    const larguras = colunas.map((c) => (LARGURA_UTIL * (c.peso ?? 1)) / pesoTotal)
    const xs = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((s, l) => s + l, 0))
    const PAD = 8
    const TAM = 9
    const ALT_SUB = 11
    const LARGURA_SETA = 9
    const ESPACO = 10 // altura de uma linha vazia

    type Partes = { linhas: string[][]; setas: (Seta | null)[] }
    function partes(celulas: string[], f: PDFFont, marca: boolean, tamanho = TAM): Partes {
      const setas: (Seta | null)[] = []
      const linhasCel = celulas.map((c, i) => {
        const { seta: s, texto: t } = separarSeta(c ?? '')
        setas.push(s)
        const largura = larguras[i]! - 2 * PAD - (i === 0 && marca ? 11 : 0) - (s ? LARGURA_SETA : 0)
        return quebrarTexto(textoPdf(t), f, largura, tamanho)
      })
      return { linhas: linhasCel, setas }
    }
    const vazia = (p: Partes) => p.linhas.every((l) => l.every((t) => !t))
    const alturaDe = (p: Partes) => (vazia(p) ? ESPACO : 20 + (Math.max(1, ...p.linhas.map((x) => x.length)) - 1) * ALT_SUB)

    function linha(p: Partes, f: PDFFont, tamanho: number, opc: { fundo?: RGB; cor?: RGB; cores?: Record<number, RGB>; marca?: RGB }) {
      const h = alturaDe(p)
      if (vazia(p)) {
        y -= h
        return
      }
      pagina.drawRectangle({
        x: MARGEM,
        y: y - h,
        width: LARGURA_UTIL,
        height: h,
        borderColor: COR_BORDA,
        borderWidth: 0.6,
        ...(opc.fundo ? { color: opc.fundo } : {}),
      })
      for (let i = 1; i < colunas.length; i++) {
        pagina.drawLine({ start: { x: xs[i]!, y }, end: { x: xs[i]!, y: y - h }, thickness: 0.6, color: COR_BORDA })
      }
      p.linhas.forEach((linhasCelula, i) => {
        const coluna = colunas[i]!
        const cor = opc.cores?.[i] ?? opc.cor ?? COR_TEXTO
        const s = p.setas[i]
        let x0 = xs[i]! + PAD
        if (i === 0 && opc.marca) {
          pagina.drawCircle({ x: x0 + 3, y: y - 13.5 + 3, size: 3, color: opc.marca })
          x0 += 11
        }
        linhasCelula.forEach((l, k) => {
          const yy = y - 13.5 - k * ALT_SUB
          let xTexto = x0 + (s ? LARGURA_SETA : 0)
          if (coluna.direita) {
            const fim = xs[i]! + larguras[i]! - PAD
            xTexto = fim - f.widthOfTextAtSize(l, tamanho)
            textoDireita(l, fim, yy, tamanho, f, cor)
          } else texto(l, xTexto, yy, tamanho, f, cor)
          // A seta fica antes da primeira linha do texto.
          if (s && k === 0) seta(s, xTexto - LARGURA_SETA, yy)
        })
      })
      y -= h
    }

    const temCabecalho = colunas.some((c) => c.titulo)
    const cab = partes(colunas.map((c) => c.titulo), negrito, false, 8)
    const cabecalho = () => {
      if (temCabecalho) linha(cab, negrito, 8, { fundo: COR_FUNDO, cor: COR_SUAVE })
    }

    const primeira = linhas[0] ? alturaDe(partes(linhas[0].celulas, fonte, !!linhas[0].marca)) : 0
    garantir((titulo ? 16 : 0) + (temCabecalho ? alturaDe(cab) : 0) + primeira)
    if (titulo) seccao(titulo)
    cabecalho()
    for (const l of linhas) {
      const f = l.total ? negrito : fonte
      const p = partes(l.celulas, f, !!l.marca)
      if (garantir(alturaDe(p))) {
        if (titulo) seccao(`${titulo} (continuação)`)
        cabecalho()
      }
      linha(p, f, TAM, { fundo: l.total ? COR_FUNDO : undefined, cores: l.cores, marca: l.marca })
    }
    y -= 22
  }

  function contas(grupos: GrupoContas[], rotulos: RotulosConta = ROTULOS_CONTA_PT) {
    for (const grupo of grupos) {
      if (!grupo.contas.length) continue
      const cor = grupo.cor ?? COR_PRIMARIA
      let tituloFeito = false
      for (const conta of grupo.contas) {
        const investimento = ehContaInvestimento(conta)
        const larguraNome = LARGURA_UTIL - 190
        const nome = quebrarTexto(textoPdf(conta.nome), negrito, larguraNome, 10.5)
        const detalhe = [conta.subtipo_de_conta, ibanVisivel(conta), conta.moeda]
          .filter(Boolean)
          .map((t) => textoPdf(String(t)))
          .join(' · ')
        const linhasDetalhe = quebrarTexto(detalhe, fonte, larguraNome, 8)
        const alturaTexto = 14 + nome.length * 13 + linhasDetalhe.length * 10
        const h = Math.max(alturaTexto, 46) + (investimento ? 40 : 0)

        if (!tituloFeito) {
          garantir(16 + h + 8)
          seccao(grupo.titulo, cor)
          tituloFeito = true
        } else if (garantir(h + 8)) {
          seccao(`${grupo.titulo} (continuação)`, cor)
        }

        const corConta = grupo.cor ? cor : corDoTipo(conta.tipo_de_conta)
        const x = MARGEM
        cartao(x, y, LARGURA_UTIL, h, COR_BRANCO, corConta)
        const dentro = x + 16
        const direita = x + LARGURA_UTIL - 14
        let yy = y - 18
        for (const l of nome) {
          texto(l, dentro, yy, 10.5, negrito)
          yy -= 13
        }
        yy += 2
        for (const l of linhasDetalhe) {
          texto(l, dentro, yy, 8, fonte, COR_SUAVE)
          yy -= 10
        }

        textoDireita(rotulos.saldo.toUpperCase(), direita, y - 16, 7, negrito, COR_SUAVE)
        const saldo = fmt(conta.valor, conta.sigla_da_moeda)
        textoDireita(saldo, direita, y - 32, tamanhoQueCabe(saldo, negrito, 170, 13, 8), negrito, corDoValor(conta.valor))

        if (investimento) {
          const topo = y - h + 40
          pagina.drawLine({ start: { x: x + 5, y: topo }, end: { x: x + LARGURA_UTIL, y: topo }, thickness: 0.6, color: COR_BORDA })
          const atual = conta.valor_atual ?? 0
          const investido = conta.valor_investido ?? 0
          const variacao = atual - investido
          const campos: [string, string, RGB][] = [
            [rotulos.carteira, fmt(investido, conta.sigla_da_moeda), COR_TEXTO],
            [rotulos.valorAtual, fmt(atual, conta.sigla_da_moeda), COR_TEXTO],
            [rotulos.variacao, `${variacao > 0 ? '+' : ''}${fmt(variacao, conta.sigla_da_moeda)}`, corDaVariacao(variacao)],
            [rotulos.total, fmt(conta.valor + atual, conta.sigla_da_moeda), corDoValor(conta.valor + atual)],
          ]
          const wCampo = (LARGURA_UTIL - 24) / campos.length
          campos.forEach(([rotulo, valor, corValor], k) => {
            const xc = dentro + k * wCampo
            texto(rotulo, xc, topo - 15, tamanhoQueCabe(rotulo, fonte, wCampo - 8, 7, 5), fonte, COR_SUAVE)
            texto(valor, xc, topo - 29, tamanhoQueCabe(valor, negrito, wCampo - 8, 9, 6), negrito, corValor)
          })
        }
        y -= h + 8
      }
      y -= 10
    }
  }

  function aviso(t: string) {
    const linhas = quebrarTexto(textoPdf(t), fonte, LARGURA_UTIL - 28, 9)
    const h = 16 + linhas.length * 12
    garantir(h + 8)
    cartao(MARGEM, y, LARGURA_UTIL, h, COR_AVISO_FUNDO, COR_AVISO_BORDA, COR_AVISO_BORDA)
    linhas.forEach((l, k) => texto(l, MARGEM + 16, y - 19 - k * 12, 9, fonte, COR_TEXTO))
    y -= h + 20
  }

  function vazio(t: string) {
    garantir(58)
    cartao(MARGEM, y, LARGURA_UTIL, 50, COR_FUNDO)
    texto(t, MARGEM + 16, y - 29, 11, fonte, COR_SUAVE)
    y -= 64
  }

  function paragrafo(t: string) {
    const linhas = quebrarTexto(textoPdf(t), fonte, LARGURA_UTIL, 10)
    garantir(linhas.length * 14 + 10)
    linhas.forEach((l, k) => texto(l, MARGEM, y - 10 - k * 14, 10, fonte, COR_TEXTO))
    y -= linhas.length * 14 + 16
  }

  function legendaEm(legenda: LegendaGrafico[], x: number, yy: number) {
    let xx = x
    for (const l of legenda) {
      pagina.drawRectangle({ x: xx, y: yy - 1, width: 8, height: 8, color: l.cor })
      texto(l.nome, xx + 12, yy, 8.5, fonte, COR_SUAVE)
      xx += 12 + fonte.widthOfTextAtSize(textoPdf(l.nome), 8.5) + 16
    }
  }

  function barras(grupos: GrupoBarras[], legenda: LegendaGrafico[] = []) {
    if (!grupos.length) return
    const larguraRotulo = 110
    const larguraTexto = 92
    const xBarra = MARGEM + 12 + larguraRotulo
    const larguraBarra = LARGURA_UTIL - 24 - larguraRotulo - larguraTexto
    const ALT_BARRA = 11
    const ESPACO = 4
    const maximo = Math.max(1, ...grupos.flatMap((g) => g.barras.map((b) => Math.max(0, b.valor))))
    const alturaGrupo = (g: GrupoBarras) => g.barras.length * (ALT_BARRA + ESPACO) + 8
    const altura = (legenda.length ? 22 : 10) + grupos.reduce((s, g) => s + alturaGrupo(g), 0) + 6
    garantir(Math.min(altura, ALTURA - 140) + 8)
    const topo = y
    cartao(MARGEM, topo, LARGURA_UTIL, altura)
    let yy = topo - 10
    if (legenda.length) {
      legendaEm(legenda, MARGEM + 12, yy - 8)
      yy -= 22
    }
    for (const g of grupos) {
      const h = alturaGrupo(g)
      const rotulo = quebrarTexto(textoPdf(g.rotulo), negrito, larguraRotulo - 8, 8.5)
      rotulo.slice(0, 2).forEach((l, k) => texto(l, MARGEM + 12, yy - 9 - k * 10, 8.5, negrito, COR_TEXTO))
      g.barras.forEach((b, k) => {
        const yb = yy - (k + 1) * (ALT_BARRA + ESPACO) + ESPACO
        pagina.drawRectangle({ x: xBarra, y: yb, width: larguraBarra, height: ALT_BARRA, color: COR_FUNDO })
        const w = (Math.max(0, b.valor) / maximo) * larguraBarra
        if (w > 0) pagina.drawRectangle({ x: xBarra, y: yb, width: Math.max(1.5, w), height: ALT_BARRA, color: b.cor })
        const tam = tamanhoQueCabe(b.texto, negrito, larguraTexto - 8, 8, 5.5)
        texto(b.texto, xBarra + larguraBarra + 8, yb + 2.5, tam, negrito, COR_TEXTO)
      })
      yy -= h
    }
    y = topo - altura - 14
  }

  /** Caminho SVG de um anel entre os ângulos `a0` e `a1` (radianos, a partir das 12 h, sentido horário). */
  function caminhoAnel(cx: number, cy: number, r: number, ri: number, a0: number, a1: number): string {
    const ponto = (raio: number, a: number) => `${(cx + raio * Math.sin(a)).toFixed(2)} ${(cy - raio * Math.cos(a)).toFixed(2)}`
    return (
      `M ${ponto(r, a0)} A ${r} ${r} 0 0 1 ${ponto(r, a1)} ` +
      `L ${ponto(ri, a1)} A ${ri} ${ri} 0 0 0 ${ponto(ri, a0)} Z`
    )
  }

  function circular(fatias: FatiaCircular[], centro?: { valor: string; rotulo: string }) {
    const visiveis = fatias.filter((f) => f.valor > 0)
    const total = visiveis.reduce((s, f) => s + f.valor, 0)
    const R = 52
    const RI = 32
    const altura = Math.max(2 * R + 28, visiveis.length * 18 + 28)
    garantir(altura + 8)
    const topo = y
    cartao(MARGEM, topo, LARGURA_UTIL, altura)
    const cx = R + 16
    const cy = altura / 2
    if (total > 0) {
      let a = 0
      for (const f of visiveis) {
        const fim = a + (f.valor / total) * 2 * Math.PI
        // Arcos de no máximo 90° (um arco de 360° não se desenha).
        for (let a0 = a; a0 < fim - 1e-6; a0 += Math.PI / 2) {
          const a1 = Math.min(fim, a0 + Math.PI / 2)
          pagina.drawSvgPath(caminhoAnel(cx, cy, R, RI, a0, a1), { x: MARGEM, y: topo, color: f.cor })
        }
        a = fim
      }
    } else {
      pagina.drawSvgPath(caminhoAnel(cx, cy, R, RI, 0, Math.PI), { x: MARGEM, y: topo, color: COR_FUNDO })
      pagina.drawSvgPath(caminhoAnel(cx, cy, R, RI, Math.PI, 2 * Math.PI), { x: MARGEM, y: topo, color: COR_FUNDO })
    }
    if (centro) {
      const xc = MARGEM + cx
      const yc = topo - cy
      const tamValor = tamanhoQueCabe(centro.valor, negrito, 2 * RI - 8, 10, 5.5)
      const lv = textoPdf(centro.valor)
      pagina.drawText(lv, { x: xc - negrito.widthOfTextAtSize(lv, tamValor) / 2, y: yc - 1, size: tamValor, font: negrito, color: COR_TEXTO })
      const lr = textoPdf(centro.rotulo)
      const tamRotulo = tamanhoQueCabe(centro.rotulo, fonte, 2 * RI - 8, 7, 5)
      pagina.drawText(lr, { x: xc - fonte.widthOfTextAtSize(lr, tamRotulo) / 2, y: yc - 11, size: tamRotulo, font: fonte, color: COR_SUAVE })
    }
    // Legenda: cor, nome, valor e %.
    const xl = MARGEM + 2 * R + 48
    const direita = MARGEM + LARGURA_UTIL - 16
    let yy = topo - (altura - visiveis.length * 18) / 2 - 10
    for (const f of visiveis) {
      pagina.drawRectangle({ x: xl, y: yy - 1, width: 9, height: 9, color: f.cor })
      texto(f.nome, xl + 15, yy, 9, negrito, COR_TEXTO)
      textoDireita(f.texto, direita, yy, 9, fonte, COR_TEXTO)
      yy -= 18
    }
    y = topo - altura - 14
  }

  function progresso(fracao: number, esquerda: string, direita: string, cor: RGB = COR_POSITIVO) {
    garantir(40)
    texto(esquerda, MARGEM, y - 9, 8.5, negrito, COR_TEXTO)
    textoDireita(direita, LARGURA - MARGEM, y - 9, 8.5, fonte, COR_SUAVE)
    const yb = y - 26
    pagina.drawRectangle({ x: MARGEM, y: yb, width: LARGURA_UTIL, height: 9, color: COR_FUNDO, borderColor: COR_BORDA, borderWidth: 0.5 })
    const f = Math.max(0, Math.min(1, fracao))
    if (f > 0) pagina.drawRectangle({ x: MARGEM, y: yb, width: LARGURA_UTIL * f, height: 9, color: cor })
    y -= 40
  }

  async function guardar(): Promise<Uint8Array> {
    const paginas = pdfDoc.getPages()
    paginas.forEach((p, i) => {
      pagina = p
      p.drawLine({ start: { x: MARGEM, y: MARGEM + 10 }, end: { x: LARGURA - MARGEM, y: MARGEM + 10 }, thickness: 0.6, color: COR_BORDA })
      const rodape = `Personal Management · ${linhasTitulo.join(' ')}`
      texto(rodape, MARGEM, MARGEM - 2, tamanhoQueCabe(rodape, fonte, LARGURA_UTIL - 90, 7.5, 5), fonte, COR_SUAVE)
      textoDireita(`Página ${i + 1} de ${paginas.length}`, LARGURA - MARGEM, MARGEM - 2, 7.5, fonte, COR_SUAVE)
    })
    return await pdfDoc.save()
  }

  novaPagina(true)
  return { seccao, indicadores, indicadorUnico, tabela, contas, aviso, vazio, paragrafo, barras, circular, progresso, guardar }
}
