import type { PosicaoInvestimento } from '~/types/dominio'
import { formatarDinheiro, formatarNumero } from './formato'

/** Nome mostrado de uma ação (posição): o nome do ativo ou, nas antigas, o ticker. */
export function nomeDaAcao(posicao: Pick<PosicaoInvestimento, 'nome' | 'ticker'>): string {
  return (posicao.nome || posicao.ticker || '').trim()
}

/** Ações por ordem alfabética do nome (sem distinguir maiúsculas nem acentos). */
export function ordenarAcoes<T extends Pick<PosicaoInvestimento, 'nome' | 'ticker' | 'id_posicao'>>(
  posicoes: readonly T[],
): T[] {
  return [...posicoes].sort(
    (a, b) =>
      nomeDaAcao(a).localeCompare(nomeDaAcao(b), 'pt', { sensitivity: 'base', numeric: true })
      || a.id_posicao - b.id_posicao,
  )
}

/** Texto normalizado para pesquisa: minúsculas, sem acentos nem espaços nas pontas. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/**
 * Filtra as ações pelo texto pesquisado (parte ou todo) no **nome do ativo** (ou
 * ticker, nas antigas), no **ISIN**, na **estratégia** (também no texto
 * traduzido da estratégia, `textoEstrategia`) ou na **capitalização**. Sem texto devolve todas.
 */
export function filtrarAcoes<
  T extends Pick<PosicaoInvestimento, 'nome' | 'ticker' | 'isin' | 'estrategia'> &
    Partial<Pick<PosicaoInvestimento, 'capitalizacao'>>,
>(
  posicoes: readonly T[],
  pesquisa: string,
  textoEstrategia: (estrategia: string | null) => string = (e) => e ?? '',
): T[] {
  const termo = normalizar(pesquisa)
  if (!termo) return [...posicoes]
  return posicoes.filter((p) => {
    const campos = [nomeDaAcao(p), p.isin ?? '', p.estrategia ?? '', p.estrategia ? textoEstrategia(p.estrategia) : '', p.capitalizacao ?? '']
    return campos.some((campo) => normalizar(campo).includes(termo))
  })
}

/** Moeda do ativo de uma ação: a gravada ou, nas antigas, a da conta. */
export function moedaDaAcao(posicao: Pick<PosicaoInvestimento, 'sigla_da_moeda'>, siglaConta: string): string {
  return posicao.sigla_da_moeda || siglaConta
}

/**
 * Converte um valor (cêntimos) da moeda do ativo para a moeda da conta com a
 * taxa manual (1 unidade do ativo = `taxa` da conta). `null` sem valor ou sem
 * taxa válida.
 */
export function converterParaConta(centimos: number | null, taxa: number | null | undefined): number | null {
  if (centimos === null || !taxa || !Number.isFinite(taxa) || taxa <= 0) return null
  return Math.round(centimos * taxa)
}

/** Variação de preço de uma ação: último preço − preço médio (por unidade). */
export interface VariacaoPreco {
  /** Diferença por unidade, em cêntimos (moeda do ativo); negativa se desceu. */
  valor: number
  /** Variação em % do preço médio (ex.: 12.5); `null` com preço médio 0. */
  percentagem: number | null
}

/**
 * Variação entre o preço médio (de compra) e o último preço (o negociado
 * atualmente), por unidade. Valores em cêntimos; `null` se faltar algum dos dois.
 */
export function variacaoPreco(precoMedio: number | null, precoUltimo: number | null): VariacaoPreco | null {
  if (precoMedio === null || precoUltimo === null) return null
  const valor = precoUltimo - precoMedio
  const percentagem = precoMedio > 0 ? Math.round((valor / precoMedio) * 10000) / 100 : null
  return { valor, percentagem }
}

/** «+1,50 € (+12,5%)» / «-0,40 US$ (-3,2%)» / «0,00 € (0%)»; «—» sem variação. */
export function textoVariacaoPreco(variacao: VariacaoPreco | null, sigla: string): string {
  if (!variacao) return '—'
  const sinal = (n: number) => (n > 0 ? '+' : '')
  const valor = `${sinal(variacao.valor)}${formatarDinheiro(variacao.valor, sigla)}`
  if (variacao.percentagem === null) return valor
  return `${valor} (${sinal(variacao.percentagem)}${formatarNumero(variacao.percentagem, 2)}%)`
}

/** «↑» se subiu, «↓» se desceu, «→» sem variação (o PDF desenha-as como triângulos). */
export function setaVariacao(valor: number): string {
  return valor > 0 ? '↑' : valor < 0 ? '↓' : '→'
}

/** Totais das ações de uma conta (preço × quantidade), na moeda da conta. */
export interface TotaisAcoes {
  /** Soma de preço médio × quantidade (cêntimos). */
  medio: number
  /** Soma de último preço × quantidade (cêntimos). */
  ultimo: number
  /** Variação das ações com os dois preços: (último − médio) × quantidade; `null` se nenhuma tiver os dois. */
  variacao: VariacaoPreco | null
  /** Ações noutra moeda sem taxa de câmbio (ficam fora dos totais). */
  semCambio: number
}

type PosicaoTotal = Pick<
  PosicaoInvestimento,
  'quantidade' | 'preco_medio' | 'preco_ultimo' | 'sigla_da_moeda' | 'taxa_cambio'
>

/**
 * Totais do preço médio, do último preço e da variação das ações, ponderados pela
 * quantidade e convertidos para a moeda da conta (as ações noutra moeda usam a sua
 * taxa; sem taxa ficam de fora e contam em `semCambio`). A % da variação é sobre o
 * total ao preço médio das ações que têm os dois preços.
 */
export function totaisAcoes(posicoes: readonly PosicaoTotal[], siglaConta: string): TotaisAcoes {
  let medio = 0
  let ultimo = 0
  let variacao = 0
  let baseVariacao = 0
  let comVariacao = false
  let semCambio = 0
  for (const p of posicoes) {
    const noutraMoeda = moedaDaAcao(p, siglaConta) !== siglaConta
    const naConta = (centimos: number | null): number | null => {
      if (centimos === null) return null
      const total = centimos * p.quantidade
      return noutraMoeda ? converterParaConta(total, p.taxa_cambio) : Math.round(total)
    }
    if (noutraMoeda && !(Number(p.taxa_cambio) > 0)) {
      if (p.preco_medio !== null || p.preco_ultimo !== null) semCambio++
      continue
    }
    const m = naConta(p.preco_medio)
    const u = naConta(p.preco_ultimo)
    if (m !== null) medio += m
    if (u !== null) ultimo += u
    if (m !== null && u !== null) {
      variacao += u - m
      baseVariacao += m
      comVariacao = true
    }
  }
  const percentagem = baseVariacao > 0 ? Math.round((variacao / baseVariacao) * 10000) / 100 : null
  return { medio, ultimo, variacao: comVariacao ? { valor: variacao, percentagem } : null, semCambio }
}
