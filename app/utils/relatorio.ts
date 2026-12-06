import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { PDFFont, PDFPage, RGB } from 'pdf-lib'
import type { Conta } from '~/types/dominio'
import { quebrarTexto, textoPdf } from '~/utils/analise'
import { ibanVisivel } from '~/utils/dominio'

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 40
const LARGURA_UTIL = LARGURA - 2 * MARGEM
const LIMITE_INFERIOR = MARGEM + 28 // espaço do rodapé
const RAIO = 5

const ORDEM_TIPOS = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']
const NOMES_TIPO: Record<string, string> = {
  Ordem: 'Contas à Ordem',
  Carteira: 'Carteiras Físicas / Bolso',
  Poupança: 'Contas Poupança',
  Investimento: 'Contas de Investimento',
  Refeição: 'Contas Refeição',
}

// Paleta do relatório.
const COR_PRIMARIA = rgb(0.11, 0.2, 0.34)
const COR_TEXTO = rgb(0.13, 0.15, 0.19)
const COR_SUAVE = rgb(0.42, 0.46, 0.52)
const COR_BORDA = rgb(0.78, 0.8, 0.84)
const COR_FUNDO = rgb(0.96, 0.97, 0.98)
const COR_BRANCO = rgb(1, 1, 1)
const COR_POSITIVO = rgb(0.09, 0.5, 0.27)
const COR_NEGATIVO = rgb(0.75, 0.16, 0.16)
const CORES_TIPO: Record<string, RGB> = {
  Ordem: rgb(0.15, 0.39, 0.78),
  Carteira: rgb(0.85, 0.55, 0.05),
  Poupança: rgb(0.1, 0.6, 0.4),
  Investimento: rgb(0.47, 0.27, 0.75),
  Refeição: rgb(0.85, 0.33, 0.2),
}

/** "AAAA-MM-DD" -> "dd/mm/aaaa". */
function formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-')
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data
}

/** Cêntimos -> "1 234,56 EUR" (com sinal quando negativo). */
export function formatarValorRelatorio(centimos: number, sigla: string): string {
  const sinal = centimos < 0 ? '-' : ''
  const [inteiro, decimal] = (Math.abs(centimos) / 100).toFixed(2).split('.')
  const milhares = inteiro!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${sinal}${milhares},${decimal} ${sigla}`
}

/** Conta "de investimento": tipo Investimento ou Poupança Investimento. */
function ehInvestimento(conta: Conta): boolean {
  return (
    conta.tipo_de_conta === 'Investimento' ||
    (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
  )
}

/** Nome do ficheiro PDF, com a data atual. */
export function nomeRelatorio(): string {
  return `saldos-bancarios-${new Date().toISOString().slice(0, 10)}.pdf`
}

/** Totais de um conjunto de contas, por moeda (ordem de aparição). */
export type TotalMoeda = { sigla: string; contas: number; saldo: number; atual: number; total: number }

/** Saldo bancário, valor atual da carteira (investimento) e total, por moeda. */
export function totaisPorMoeda(contas: Conta[]): TotalMoeda[] {
  const porMoeda = new Map<string, TotalMoeda>()
  for (const conta of contas) {
    const sigla = conta.sigla_da_moeda
    const t = porMoeda.get(sigla) ?? { sigla, contas: 0, saldo: 0, atual: 0, total: 0 }
    t.contas++
    t.saldo += conta.valor
    if (ehInvestimento(conta)) t.atual += conta.valor_atual
    t.total = t.saldo + t.atual
    porMoeda.set(sigla, t)
  }
  return [...porMoeda.values()]
}

/** Tipos de conta pela ordem do relatório (os desconhecidos no fim). */
function tiposOrdenados(contas: Conta[]): string[] {
  const tipos = new Set(contas.map((c) => c.tipo_de_conta))
  return [...ORDEM_TIPOS.filter((t) => tipos.has(t)), ...[...tipos].filter((t) => !ORDEM_TIPOS.includes(t))]
}

/** Caminho SVG de um retângulo com cantos arredondados (origem no canto superior esquerdo). */
function caminhoArredondado(w: number, h: number, r = RAIO): string {
  return (
    `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} ` +
    `H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`
  )
}

/**
 * Gera o relatório PDF dos saldos bancários atuais, como um painel: cabeçalho,
 * cartões com o total de cada moeda, tabela com o resumo por tipo de conta e,
 * por fim, cada conta num cartão com borda (agrupadas por tipo). Nas contas de
 * investimento mostra também a carteira e o valor atual; o total de cada moeda é
 * o saldo + o valor atual das carteiras.
 */
export async function gerarRelatorio(contas: Conta[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const negrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  pdfDoc.setTitle('Relatório de Saldos Bancários')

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
  function cartao(x: number, topo: number, w: number, h: number, fundo: RGB = COR_BRANCO, faixa?: RGB) {
    pagina.drawSvgPath(caminhoArredondado(w, h), { x, y: topo, color: fundo })
    if (faixa) {
      const r = RAIO
      pagina.drawSvgPath(`M ${r} 0 H 5 V ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: topo, color: faixa })
    }
    pagina.drawSvgPath(caminhoArredondado(w, h), { x, y: topo, borderColor: COR_BORDA, borderWidth: 0.8 })
  }

  function novaPagina(primeira = false) {
    pagina = pdfDoc.addPage([LARGURA, ALTURA])
    const alturaBanda = primeira ? 78 : 40
    pagina.drawRectangle({ x: 0, y: ALTURA - alturaBanda, width: LARGURA, height: alturaBanda, color: COR_PRIMARIA })
    if (primeira) {
      texto('Relatório de Saldos Bancários', MARGEM, ALTURA - 38, 20, negrito, COR_BRANCO)
      texto(gerado, MARGEM, ALTURA - 58, 9, fonte, rgb(0.8, 0.85, 0.92))
      const nContas = `${contas.length} ${contas.length === 1 ? 'conta' : 'contas'}`
      textoDireita(nContas, LARGURA - MARGEM, ALTURA - 38, 11, negrito, COR_BRANCO)
    } else {
      texto('Relatório de Saldos Bancários', MARGEM, ALTURA - 25, 11, negrito, COR_BRANCO)
      textoDireita(gerado, LARGURA - MARGEM, ALTURA - 25, 8, fonte, rgb(0.8, 0.85, 0.92))
    }
    y = ALTURA - alturaBanda - 24
  }

  /** Garante espaço para `altura` pontos; senão passa para uma página nova. */
  function garantir(altura: number): boolean {
    if (y - altura >= LIMITE_INFERIOR) return false
    novaPagina()
    return true
  }

  function tituloSeccao(t: string, cor: RGB = COR_PRIMARIA) {
    pagina.drawRectangle({ x: MARGEM, y: y - 2, width: 3, height: 13, color: cor })
    texto(t.toUpperCase(), MARGEM + 9, y, 10, negrito, COR_PRIMARIA)
    y -= 16
  }

  novaPagina(true)

  if (!contas.length) {
    cartao(MARGEM, y, LARGURA_UTIL, 50, COR_FUNDO)
    texto('Sem contas registadas.', MARGEM + 16, y - 29, 11, fonte, COR_SUAVE)
  } else {
    desenharResumoMoedas()
    desenharResumoTipos()
    desenharContas()
  }

  // Rodapé de cada página.
  const paginas = pdfDoc.getPages()
  paginas.forEach((p, i) => {
    pagina = p
    p.drawLine({
      start: { x: MARGEM, y: MARGEM + 10 },
      end: { x: LARGURA - MARGEM, y: MARGEM + 10 },
      thickness: 0.6,
      color: COR_BORDA,
    })
    texto('Personal Management · Relatório de Saldos Bancários', MARGEM, MARGEM - 2, 7.5, fonte, COR_SUAVE)
    textoDireita(`Página ${i + 1} de ${paginas.length}`, LARGURA - MARGEM, MARGEM - 2, 7.5, fonte, COR_SUAVE)
  })

  return await pdfDoc.save()

  /** Um cartão por moeda: total (saldo + valor atual), saldo, valor atual e n.º de contas. */
  function desenharResumoMoedas() {
    tituloSeccao('Resumo por moeda')
    const totais = totaisPorMoeda(contas)
    const porLinha = Math.min(3, totais.length)
    const espaco = 12
    const w = (LARGURA_UTIL - espaco * (porLinha - 1)) / porLinha
    const h = 92
    for (let i = 0; i < totais.length; i += porLinha) {
      garantir(h + 8)
      totais.slice(i, i + porLinha).forEach((t, j) => {
        const x = MARGEM + j * (w + espaco)
        cartao(x, y, w, h)
        pagina.drawRectangle({ x: x + RAIO, y: y - 3, width: w - 2 * RAIO, height: 3, color: COR_PRIMARIA })
        const dentro = x + 12
        const direita = x + w - 12
        texto(`TOTAL ${t.sigla}`, dentro, y - 20, 8, negrito, COR_SUAVE)
        const valor = formatarValorRelatorio(t.total, t.sigla)
        let tamanho = 17
        while (tamanho > 9 && negrito.widthOfTextAtSize(textoPdf(valor), tamanho) > w - 24) tamanho -= 0.5
        texto(valor, dentro, y - 42, tamanho, negrito, t.total < 0 ? COR_NEGATIVO : COR_TEXTO)
        pagina.drawLine({ start: { x: dentro, y: y - 52 }, end: { x: direita, y: y - 52 }, thickness: 0.5, color: COR_BORDA })
        const linhas: [string, string][] = [['Saldo bancário', formatarValorRelatorio(t.saldo, t.sigla)]]
        if (t.atual !== 0) linhas.push(['Valor atual das carteiras', formatarValorRelatorio(t.atual, t.sigla)])
        linhas.push(['Contas', String(t.contas)])
        linhas.forEach(([rotulo, v], k) => {
          const yy = y - 64 - k * 11
          texto(rotulo, dentro, yy, 7.5, fonte, COR_SUAVE)
          textoDireita(v, direita, yy, 7.5, negrito, COR_TEXTO)
        })
      })
      y -= h + 12
    }
    y -= 8
  }

  /** Tabela com borda: tipo de conta, moeda, n.º de contas e saldo. */
  function desenharResumoTipos() {
    const linhas: { tipo: string; sigla: string; contas: number; saldo: number }[] = []
    for (const tipo of tiposOrdenados(contas)) {
      for (const t of totaisPorMoeda(contas.filter((c) => c.tipo_de_conta === tipo))) {
        linhas.push({ tipo, sigla: t.sigla, contas: t.contas, saldo: t.saldo })
      }
    }
    const alturaLinha = 20
    const colunas = [
      { titulo: 'Tipo de conta', largura: 0.46, direita: false },
      { titulo: 'Moeda', largura: 0.14, direita: false },
      { titulo: 'N.º de contas', largura: 0.16, direita: true },
      { titulo: 'Saldo', largura: 0.24, direita: true },
    ]
    const xs: number[] = []
    let acumulado = MARGEM
    for (const c of colunas) {
      xs.push(acumulado)
      acumulado += c.largura * LARGURA_UTIL
    }

    function cabecalho() {
      pagina.drawRectangle({
        x: MARGEM,
        y: y - alturaLinha,
        width: LARGURA_UTIL,
        height: alturaLinha,
        color: COR_FUNDO,
        borderColor: COR_BORDA,
        borderWidth: 0.6,
      })
      colunas.forEach((c, i) => {
        const yy = y - 13.5
        if (c.direita) textoDireita(c.titulo, xs[i]! + c.largura * LARGURA_UTIL - 8, yy, 8, negrito, COR_SUAVE)
        else texto(c.titulo, xs[i]! + 8, yy, 8, negrito, COR_SUAVE)
      })
      y -= alturaLinha
    }

    garantir(16 + alturaLinha * 2)
    tituloSeccao('Resumo por tipo de conta')
    cabecalho()
    for (const l of linhas) {
      if (garantir(alturaLinha)) {
        tituloSeccao('Resumo por tipo de conta (continuação)')
        cabecalho()
      }
      pagina.drawRectangle({
        x: MARGEM,
        y: y - alturaLinha,
        width: LARGURA_UTIL,
        height: alturaLinha,
        borderColor: COR_BORDA,
        borderWidth: 0.6,
      })
      const yy = y - 13.5
      pagina.drawCircle({ x: xs[0]! + 11, y: yy + 3, size: 3, color: CORES_TIPO[l.tipo] ?? COR_PRIMARIA })
      texto(NOMES_TIPO[l.tipo] ?? l.tipo, xs[0]! + 19, yy, 9, fonte)
      texto(l.sigla, xs[1]! + 8, yy, 9, fonte)
      textoDireita(String(l.contas), xs[2]! + colunas[2]!.largura * LARGURA_UTIL - 8, yy, 9, fonte)
      textoDireita(formatarValorRelatorio(l.saldo, l.sigla), MARGEM + LARGURA_UTIL - 8, yy, 9, negrito, l.saldo < 0 ? COR_NEGATIVO : COR_TEXTO)
      y -= alturaLinha
    }
    y -= 22
  }

  /** Cada conta num cartão com borda e faixa da cor do tipo, agrupadas por tipo. */
  function desenharContas() {
    for (const tipo of tiposOrdenados(contas)) {
      const doTipo = contas.filter((c) => c.tipo_de_conta === tipo)
      const cor = CORES_TIPO[tipo] ?? COR_PRIMARIA
      const titulo = `${NOMES_TIPO[tipo] ?? tipo} (${doTipo.length})`
      let tituloFeito = false

      for (const conta of doTipo) {
        const investimento = ehInvestimento(conta)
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
          tituloSeccao(titulo, cor)
          tituloFeito = true
        } else if (garantir(h + 8)) {
          tituloSeccao(`${titulo} (continuação)`, cor)
        }

        const x = MARGEM
        cartao(x, y, LARGURA_UTIL, h, COR_BRANCO, cor)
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

        texto('SALDO', direita - negrito.widthOfTextAtSize('SALDO', 7), y - 16, 7, negrito, COR_SUAVE)
        textoDireita(
          formatarValorRelatorio(conta.valor, conta.sigla_da_moeda),
          direita,
          y - 32,
          13,
          negrito,
          conta.valor < 0 ? COR_NEGATIVO : COR_TEXTO,
        )

        if (investimento) {
          const topo = y - h + 40
          pagina.drawLine({ start: { x: x + 5, y: topo }, end: { x: x + LARGURA_UTIL, y: topo }, thickness: 0.6, color: COR_BORDA })
          const variacao = conta.valor_atual - conta.valor_investido
          const campos: [string, string, RGB][] = [
            ['Carteira de Investimento', formatarValorRelatorio(conta.valor_investido, conta.sigla_da_moeda), COR_TEXTO],
            ['Valor Atual da Carteira', formatarValorRelatorio(conta.valor_atual, conta.sigla_da_moeda), COR_TEXTO],
            [
              'Variação da carteira',
              `${variacao > 0 ? '+' : ''}${formatarValorRelatorio(variacao, conta.sigla_da_moeda)}`,
              variacao > 0 ? COR_POSITIVO : variacao < 0 ? COR_NEGATIVO : COR_SUAVE,
            ],
            [
              'Total (saldo + valor atual)',
              formatarValorRelatorio(conta.valor + conta.valor_atual, conta.sigla_da_moeda),
              COR_TEXTO,
            ],
          ]
          const wCampo = (LARGURA_UTIL - 16) / campos.length
          campos.forEach(([rotulo, valor, corValor], k) => {
            const xc = dentro + k * wCampo
            texto(rotulo, xc, topo - 15, 7, fonte, COR_SUAVE)
            texto(valor, xc, topo - 29, 9, negrito, corValor)
          })
        }

        y -= h + 8
      }
      y -= 10
    }
  }
}
