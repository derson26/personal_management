/**
 * Relatórios PDF de análise: tabelas (uma coluna de rótulo + colunas de valores)
 * desenhadas no mesmo formato em painel dos outros relatórios (`criarPdfPainel`).
 * Também tem as utilidades de texto dos PDF (`textoPdf`, `quebrarTexto`, setas).
 */
import type { PDFFont } from 'pdf-lib'
import { criarPdfPainel } from '~/utils/pdf-painel'

const TAMANHO = 9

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
export type Seta = (typeof SETAS)[keyof typeof SETAS]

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
  /** Tabelas extra (ex.: o detalhe de cada registo), por baixo da principal. */
  seccoes?: SeccaoPdfAnalise[]
  /** A4 na horizontal (tabelas com muitas colunas). */
  paisagem?: boolean
}

/**
 * Gera um PDF em painel com uma tabela: a primeira coluna à esquerda e as
 * restantes à direita (salvo `alinharDireita`). `linhas` são objetos cujas
 * chaves correspondem às colunas (valores já formatados como texto); os textos
 * compridos continuam na linha seguinte (nunca são cortados). As linhas com
 * `_negrito` (totais, títulos) ficam a negrito e com fundo cinzento; uma linha
 * vazia é só espaço. `subtitulo` aparece na banda do cabeçalho.
 */
export async function gerarPdfAnalise(
  titulo: string,
  colunas: ColunaAnalise[],
  linhas: LinhaAnalise[],
  subtitulo?: string,
  opcoes: OpcoesPdfAnalise = {},
): Promise<Uint8Array> {
  const pdf = await criarPdfPainel(titulo, { subtitulo, paisagem: opcoes.paisagem })
  const desenhar = (tituloTabela: string, colunasT: ColunaAnalise[], linhasT: LinhaAnalise[]) =>
    pdf.tabela(
      tituloTabela,
      colunasT.map((c, i) => ({ titulo: c.rotulo, peso: c.peso, direita: c.alinharDireita ?? i > 0 })),
      linhasT.map((l) => ({ celulas: colunasT.map((c) => l[c.chave] ?? ''), total: !!l._negrito })),
    )
  desenhar('', colunas, linhas)
  for (const seccao of opcoes.seccoes ?? []) desenhar(seccao.titulo, seccao.colunas, seccao.linhas)
  return await pdf.guardar()
}
