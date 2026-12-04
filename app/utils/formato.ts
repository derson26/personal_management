/**
 * Formatação/parse de valores. A base de dados guarda dinheiro em CENTIMOS
 * (inteiro) e percentagens em decimal (0.10); o frontend usa euros e "%".
 */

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
  try {
    return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: sigla }).format(valor)
  } catch {
    return `${valor.toFixed(2)} ${sigla}`.trim()
  }
}

/** "123456" -> "1 234,56 EUR" (ASCII, sem símbolo — seguro para PDF/tabelas). */
export function formatarMontante(centimos?: number | null, sigla = MOEDA_PADRAO): string {
  const valor = (Number(centimos) || 0) / 100
  const numero = new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor)
  return `${numero} ${sigla}`
}

/**
 * Lê um número escrito com vírgula **ou** ponto decimal (o teclado numérico do
 * iPhone em português só tem vírgula): «1,25», «1.25», «1 234,56», «1.234,56»,
 * «1,234.56» e «-3,5». Com os dois separadores, o último é o decimal e o outro
 * é de milhares; repetido, um separador só pode ser de milhares. Ignora espaços
 * e símbolos de moeda. Devolve `null` quando o texto está vazio ou não é número.
 */
export function lerNumero(texto: string | number | null | undefined): number | null {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null
  if (texto === null || texto === undefined) return null
  let limpo = String(texto)
    .replace(/[\s\u00a0\u202f\u2009]/g, '')
    .replace(/[€$£¥]|[A-Za-z]{3}$/g, '')
  if (!limpo) return null
  const virgula = limpo.lastIndexOf(',')
  const ponto = limpo.lastIndexOf('.')
  if (virgula >= 0 && ponto >= 0) {
    // Os dois: o último é o decimal; o outro, de milhares.
    const [milhares, decimal] = virgula > ponto ? [/\./g, ','] : [/,/g, '.']
    limpo = limpo.replace(milhares, '')
    if (limpo.split(decimal).length > 2) return null
    limpo = limpo.replace(decimal, '.')
  } else {
    const sep = virgula >= 0 ? ',' : ponto >= 0 ? '.' : ''
    // Um só separador repetido («1.234.567») só pode ser de milhares.
    if (sep && limpo.split(sep).length > 2) limpo = limpo.split(sep).join('')
    else if (sep === ',') limpo = limpo.replace(',', '.')
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(limpo)) return null
  const numero = Number(limpo)
  return Number.isFinite(numero) ? numero : null
}

/** Aceita "1.234,56", "1234.56", "1,5", 1234.56 ou null -> centimos inteiros. */
export function paraCentimos(valor: number | string | null | undefined): number {
  const numero = lerNumero(valor)
  return numero === null ? 0 : Math.round(numero * 100)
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

/** "AAAA-MM-DD" -> "17/10/2026" (data do extrato/movimentos). */
export function formatarData(data?: string | null): string {
  if (!data) return '—'
  const [ano, mes, dia] = data.split('-')
  if (!ano || !mes || !dia) return data
  return `${dia}/${mes}/${ano}`
}

/**
 * "AAAA-MM-DD HH:MM:SS" em UTC (o `datetime('now')` do SQLite) -> "16/11/2026 14:32"
 * na hora local do dispositivo.
 */
export function formatarDataHoraUtc(valor?: string | null): string {
  if (!valor) return '—'
  const data = new Date(`${valor.replace(' ', 'T')}Z`)
  if (Number.isNaN(data.getTime())) return valor
  const d = (n: number) => String(n).padStart(2, '0')
  return `${d(data.getDate())}/${d(data.getMonth() + 1)}/${data.getFullYear()} ${d(data.getHours())}:${d(data.getMinutes())}`
}

/**
 * Hora local (HH:MM:SS) de uma data/hora gravada em UTC pelo SQLite
 * (`datetime('now')`, «AAAA-MM-DD HH:MM:SS»). Usado no extrato das contas.
 */
export function formatarHoraUtc(valor?: string | null): string {
  if (!valor) return ''
  const data = new Date(`${valor.replace(' ', 'T')}Z`)
  if (Number.isNaN(data.getTime())) return ''
  const d = (n: number) => String(n).padStart(2, '0')
  return `${d(data.getHours())}:${d(data.getMinutes())}:${d(data.getSeconds())}`
}

/** Data de hoje no formato "AAAA-MM-DD" (para `<input type="date">`). */
export function dataHoje(): string {
  const agora = new Date()
  const mes = String(agora.getMonth() + 1).padStart(2, '0')
  const dia = String(agora.getDate()).padStart(2, '0')
  return `${agora.getFullYear()}-${mes}-${dia}`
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
  const [mes = 0, ano = 0] = mesAno.split('-').map(Number)
  return ano * 12 + (mes - 1)
}

/** Mês seguinte a um `mes_ano` "MM-AAAA". */
export function proximoMesAno(mesAno: string): string {
  const [mes = 0, ano = 0] = mesAno.split('-').map(Number)
  const indice = ano * 12 + (mes - 1) + 1
  const novoAno = Math.floor(indice / 12)
  const novoMes = (indice % 12) + 1
  return `${String(novoMes).padStart(2, '0')}-${novoAno}`
}

/** Meses completos entre dois meses (inclusive no inicial, exclusive no final). */
export function mesesEntre(mesInicio: number, anoInicio: number, mesFim: number, anoFim: number): number {
  return (anoFim - anoInicio) * 12 + (mesFim - mesInicio)
}

/** Símbolo de moeda (€, $, …) a partir da sigla (EUR, USD, …). */
export function simboloDeMoeda(sigla: string): string {
  try {
    const simbolo = new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: sigla,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((parte) => parte.type === 'currency')?.value
    return simbolo || sigla
  } catch {
    return sigla
  }
}

/** Formata um número com o locale pt-PT (ex.: 6,5). */
export function formatarNumero(valor: number, casas = 2): string {
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: casas }).format(valor)
}

/** Meses inteiros entre hoje e uma data "AAAA-MM-DD" (positivo se no futuro). */
export function mesesAteData(dataFim: string): number {
  if (!dataFim) return 0
  const fim = new Date(`${dataFim}T00:00:00`)
  const hoje = new Date()
  return (fim.getFullYear() - hoje.getFullYear()) * 12 + (fim.getMonth() - hoje.getMonth())
}

/**
 * Soma `anos` a uma data "AAAA-MM-DD" (29 de fevereiro passa a 28 nos anos
 * que não são bissextos).
 */
export function somarAnos(data: string, anos: number): string {
  const [ano, mes, dia] = data.split('-').map(Number)
  if (!ano || !mes || !dia) return ''
  const novoAno = ano + anos
  const ultimoDia = new Date(Date.UTC(novoAno, mes, 0)).getUTCDate()
  const d = Math.min(dia, ultimoDia)
  return `${String(novoAno).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** "30 Out 2027" (mês abreviado na língua da app) a partir de "AAAA-MM-DD". */
export function formatarDiaMesAno(data: string, lingua: string): string {
  const [ano, mes, dia] = data.split('-').map(Number)
  if (!ano || !mes || !dia) return data
  let nomeMes = mes.toString()
  try {
    nomeMes = new Intl.DateTimeFormat(lingua, { month: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(ano, mes - 1, dia)))
      .replace('.', '')
  } catch {
    // língua desconhecida: fica o número do mês
  }
  return `${dia} ${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} ${ano}`
}

/** "X meses" ou "X anos e Y meses" a partir de um número de meses. */
export function formatarDuracao(meses: number): string {
  if (meses <= 0) return '—'
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  if (anos && resto) {
    return `${anos} ${anos > 1 ? 'anos' : 'ano'} e ${resto} ${resto > 1 ? 'meses' : 'mês'}`
  }
  if (anos) return `${anos} ${anos > 1 ? 'anos' : 'ano'}`
  return `${meses} ${meses > 1 ? 'meses' : 'mês'}`
}
