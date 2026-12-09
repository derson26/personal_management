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
 * traduzido da estratégia, `textoEstrategia`), na **capitalização**, no **país** ou na
 * **bolsa** (nome ou código). Sem texto devolve todas.
 */
export function filtrarAcoes<
  T extends Pick<PosicaoInvestimento, 'nome' | 'ticker' | 'isin' | 'estrategia'> &
    Partial<Pick<PosicaoInvestimento, 'capitalizacao' | 'pais' | 'bolsa_nome' | 'bolsa_codigo'>>,
>(
  posicoes: readonly T[],
  pesquisa: string,
  textoEstrategia: (estrategia: string | null) => string = (e) => e ?? '',
): T[] {
  const termo = normalizar(pesquisa)
  if (!termo) return [...posicoes]
  return posicoes.filter((p) => {
    const campos = [nomeDaAcao(p), p.isin ?? '', p.estrategia ?? '', p.estrategia ? textoEstrategia(p.estrategia) : '', p.capitalizacao ?? '', p.pais ?? '', p.bolsa_nome ?? '', p.bolsa_codigo ?? '']
    return campos.some((campo) => normalizar(campo).includes(termo))
  })
}

/**
 * Bolsa de negociação de uma ação em texto: «NASDAQ (XNAS)», só o nome ou só o
 * código; '' quando não tem nenhum.
 */
export function textoBolsa(posicao: Partial<Pick<PosicaoInvestimento, 'bolsa_nome' | 'bolsa_codigo'>>): string {
  const nome = posicao.bolsa_nome?.trim() ?? ''
  const codigo = posicao.bolsa_codigo?.trim() ?? ''
  if (nome && codigo) return `${nome} (${codigo})`
  return nome || codigo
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

/** Resumo da carteira de uma conta de investimento (cêntimos, na moeda da conta). */
export interface ResumoCarteira {
  /** Carteira de Investimento (`valor_investido`). */
  investido: number
  /** Valor Atual da Carteira (`valor_atual`). */
  atual: number
  /** Valor atual − carteira de investimento; % sobre a carteira de investimento (`null` se for 0). */
  variacao: VariacaoPreco
}

/**
 * Carteira de Investimento, Valor Atual da Carteira e a variação entre os dois de
 * uma conta de investimento (os mesmos valores do cartão da conta em `/contas`).
 */
export function resumoCarteira(conta: { valor_investido: number | null; valor_atual: number | null }): ResumoCarteira {
  const investido = conta.valor_investido ?? 0
  const atual = conta.valor_atual ?? 0
  const valor = atual - investido
  const percentagem = investido > 0 ? Math.round((valor / investido) * 10000) / 100 : null
  return { investido, atual, variacao: { valor, percentagem } }
}
