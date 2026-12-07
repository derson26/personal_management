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
import { quebrarTexto, textoPdf } from '~/utils/analise'
import { ehContaInvestimento, ibanVisivel } from '~/utils/dominio'
import { corDoTipoHex, type Tom } from '~/utils/painel-contas'

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 40
const LARGURA_UTIL = LARGURA - 2 * MARGEM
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

export type OpcoesPainel = {
  subtitulo?: string
  /** Texto à direita na banda do cabeçalho (ex.: «12 contas»). */
  direita?: string
  /** Formata cêntimos na moeda indicada. */
  formatar: (centimos: number, sigla: string) => string
}

/** Construtor de um PDF em formato de painel. */
export type PdfPainel = {
  seccao: (titulo: string, cor?: RGB) => void
  indicadores: (cartoes: CartaoIndicador[]) => void
  tabela: (titulo: string, colunas: ColunaPainel[], linhas: LinhaPainel[]) => void
  contas: (grupos: GrupoContas[], rotulos?: RotulosConta) => void
  aviso: (texto: string) => void
  vazio: (texto: string) => void
  guardar: () => Promise<Uint8Array>
}

export async function criarPdfPainel(titulo: string, opcoes: OpcoesPainel): Promise<PdfPainel> {
  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const negrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  pdfDoc.setTitle(textoPdf(titulo))
  const fmt = opcoes.formatar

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

  function seccao(t: string, cor: RGB = COR_PRIMARIA) {
    garantir(40)
    pagina.drawRectangle({ x: MARGEM, y: y - 2, width: 3, height: 13, color: cor })
    texto(t, MARGEM + 9, y, 10.5, negrito, COR_PRIMARIA)
    y -= 16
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

  function tabela(titulo: string, colunas: ColunaPainel[], linhas: LinhaPainel[]) {
    const pesoTotal = colunas.reduce((s, c) => s + (c.peso ?? 1), 0)
    const larguras = colunas.map((c) => (LARGURA_UTIL * (c.peso ?? 1)) / pesoTotal)
    const xs = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((s, l) => s + l, 0))
    const PAD = 8
    const TAM = 9
    const ALT_SUB = 11

    function partes(celulas: string[], f: PDFFont, marca: boolean, tamanho = TAM): string[][] {
      return celulas.map((c, i) => quebrarTexto(textoPdf(c ?? ''), f, larguras[i]! - 2 * PAD - (i === 0 && marca ? 11 : 0), tamanho))
    }
    const alturaDe = (p: string[][]) => 20 + (Math.max(1, ...p.map((x) => x.length)) - 1) * ALT_SUB

    function linha(p: string[][], f: PDFFont, tamanho: number, opc: { fundo?: RGB; cor?: RGB; cores?: Record<number, RGB>; marca?: RGB }) {
      const h = alturaDe(p)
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
      p.forEach((linhasCelula, i) => {
        const coluna = colunas[i]!
        const cor = opc.cores?.[i] ?? opc.cor ?? COR_TEXTO
        let x0 = xs[i]! + PAD
        if (i === 0 && opc.marca) {
          pagina.drawCircle({ x: x0 + 3, y: y - 13.5 + 3, size: 3, color: opc.marca })
          x0 += 11
        }
        linhasCelula.forEach((l, k) => {
          const yy = y - 13.5 - k * ALT_SUB
          if (coluna.direita) textoDireita(l, xs[i]! + larguras[i]! - PAD, yy, tamanho, f, cor)
          else texto(l, x0, yy, tamanho, f, cor)
        })
      })
      y -= h
    }

    const cab = partes(colunas.map((c) => c.titulo), negrito, false, 8)
    const cabecalho = () => linha(cab, negrito, 8, { fundo: COR_FUNDO, cor: COR_SUAVE })

    const primeira = linhas[0] ? alturaDe(partes(linhas[0].celulas, fonte, !!linhas[0].marca)) : 0
    garantir(16 + alturaDe(cab) + primeira)
    seccao(titulo)
    cabecalho()
    for (const l of linhas) {
      const f = l.total ? negrito : fonte
      const p = partes(l.celulas, f, !!l.marca)
      if (garantir(alturaDe(p))) {
        seccao(`${titulo} (continuação)`)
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
  return { seccao, indicadores, tabela, contas, aviso, vazio, guardar }
}
