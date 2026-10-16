/**
 * Formatação/parse de valores. A base de dados guarda dinheiro em CENTIMOS
 * (inteiro) e percentagens em decimal (0.10); o frontend usa euros e "%".
 */

export const MOEDAS = [
  { moeda: 'Euro', sigla: 'EUR' },
  { moeda: 'Dólar Americano', sigla: 'USD' },
  { moeda: 'Libra Esterlina', sigla: 'GBP' },
  { moeda: 'Franco Suíço', sigla: 'CHF' },
  { moeda: 'Real Brasileiro', sigla: 'BRL' },
  { moeda: 'Kwanza', sigla: 'AOA' },
  { moeda: 'Metical', sigla: 'MZN' },
  { moeda: 'Escudo Cabo-verdiano', sigla: 'CVE' },
]

export const MOEDAS_CONHECIDAS = MOEDAS.map((item) => item.sigla)
export const MOEDA_PADRAO = 'EUR'

export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export function formatarDinheiro(centimos?: number | null, sigla = MOEDA_PADRAO): string {
  const valor = (Number(centimos) || 0) / 100
  if (!MOEDAS_CONHECIDAS.includes(sigla)) return `${valor.toFixed(2)} ${sigla}`.trim()
  return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: sigla }).format(valor)
}

/** Aceita "1.234,56", "1234.56", 1234.56 ou null -> centimos inteiros. */
export function paraCentimos(valor: number | string | null | undefined): number {
  if (valor === null || valor === undefined || valor === '') return 0
  const numero =
    typeof valor === 'number'
      ? valor
      : Number(String(valor).replace(/\s/g, '').replace('€', '').replace(',', '.'))
  return Number.isFinite(numero) ? Math.round(numero * 100) : 0
}

export function euroDeCentimos(centimos?: number | null): number {
  return (Number(centimos) || 0) / 100
}

/** Decimal guardado na BD (0.10) -> percentagem (10). */
export function percentagemDeDecimal(valor?: number | null): number {
  return Math.round((Number(valor) || 0) * 10000) / 100
}

export function formatarPercentagem(valor?: number | null): string {
  const numero = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 }).format(
    percentagemDeDecimal(valor),
  )
  return `${numero}%`
}

/** "MM-AAAA" -> "Outubro 2026". */
export function nomeDoMes(mesAno?: string | null): string {
  if (!mesAno) return '—'
  const [mes, ano] = mesAno.split('-')
  const nome = MESES[Number(mes) - 1]
  return nome ? `${nome} ${ano}` : mesAno
}

/** "MM-AAAA" -> "AAAA-MM" (formato do input type="month"). */
export function mesAnoParaInput(mesAno: string): string {
  const [mes, ano] = mesAno.split('-')
  return `${ano}-${mes}`
}

/** "AAAA-MM" -> "MM-AAAA". */
export function inputParaMesAno(valor: string): string {
  const [ano, mes] = valor.split('-')
  return `${mes}-${ano}`
}

export function mesAnoAtual(): string {
  const agora = new Date()
  return `${String(agora.getMonth() + 1).padStart(2, '0')}-${agora.getFullYear()}`
}

/** Índice numérico de um `mes_ano` "MM-AAAA" (ano*12 + mês), para comparações. */
export function indiceMesAno(mesAno: string): number {
  const [mes, ano] = mesAno.split('-').map(Number)
  return ano * 12 + (mes - 1)
}

/** Mês seguinte a um `mes_ano` "MM-AAAA". */
export function proximoMesAno(mesAno: string): string {
  const [mes, ano] = mesAno.split('-').map(Number)
  const indice = ano * 12 + (mes - 1) + 1
  const novoAno = Math.floor(indice / 12)
  const novoMes = (indice % 12) + 1
  return `${String(novoMes).padStart(2, '0')}-${novoAno}`
}

/** Meses completos entre dois meses (inclusive no inicial, exclusive no final). */
export function mesesEntre(mesInicio: number, anoInicio: number, mesFim: number, anoFim: number): number {
  return (anoFim - anoInicio) * 12 + (mesFim - mesInicio)
}

export function siglaDeMoeda(moeda: string): string {
  const encontrada = MOEDAS.find((item) => item.moeda === moeda)
  return encontrada?.sigla ?? MOEDA_PADRAO
}

// --- Posições de investimento -------------------------------------------------

export type PosicaoValores = {
  preco_compra: number
  preco_atual: number
  quantidade: number
  comissao_compra?: number
  comissao_venda?: number
}

/** Custo total da posição: preço de compra × quantidade + comissão de compra. */
export function valorInvestidoPosicao(posicao: PosicaoValores): number {
  return Math.round((posicao.preco_compra || 0) * (posicao.quantidade || 0)) + (posicao.comissao_compra || 0)
}

/** Valor de mercado atual: preço atual × quantidade. */
export function valorAtualPosicao(posicao: PosicaoValores): number {
  return Math.round((posicao.preco_atual || 0) * (posicao.quantidade || 0))
}

/** Ganho/prejuízo líquido (já com comissão de venda). */
export function ganhoPosicao(posicao: PosicaoValores): number {
  return valorAtualPosicao(posicao) - valorInvestidoPosicao(posicao) - (posicao.comissao_venda || 0)
}

/** Variação percentual face ao investido (uma casa decimal). */
export function variacaoPosicao(posicao: PosicaoValores): number {
  const investido = valorInvestidoPosicao(posicao)
  return investido > 0 ? Math.round((ganhoPosicao(posicao) / investido) * 1000) / 10 : 0
}

/** Formata um número com o locale pt-PT (ex.: 6,5). */
export function formatarNumero(valor: number, casas = 2): string {
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: casas }).format(valor)
}
