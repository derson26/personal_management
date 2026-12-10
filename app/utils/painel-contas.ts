/**
 * Dados do «painel das contas», partilhados pelo PDF (`pdf-contas.ts`,
 * `pdf-painel.ts`) e pelas páginas Análise de Contas e Análise integrada, para o
 * ecrã e o PDF mostrarem os mesmos cartões e valores. A formatação do dinheiro é
 * do chamador (`formatarDinheiro` no ecrã, `formatarMontante` no PDF).
 */
import type { Conta } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import type { ChaveMensagem } from '~/i18n/pt'
import { ehContaInvestimento } from '~/utils/dominio'

/** Ordem de apresentação das categorias de conta (como no resumo de `/contas`). */
export const ORDEM_TIPOS_CONTA = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']

/** Cor de cada categoria de conta (faixa dos cartões e bolinha das tabelas). */
export const CORES_TIPO_CONTA: Record<string, string> = {
  Ordem: '#2663c7',
  Carteira: '#d98c0d',
  Poupança: '#1a9966',
  Investimento: '#7845bf',
  Refeição: '#d95433',
}
export const COR_TIPO_OUTRO = '#1c3357'

export function corDoTipoHex(tipo: string): string {
  return CORES_TIPO_CONTA[tipo] ?? COR_TIPO_OUTRO
}

/** Tom de um valor: negativo (vermelho), positivo (verde) ou normal. */
export type Tom = 'positivo' | 'negativo' | undefined

export const tomDoValor = (centimos: number): Tom => (centimos < 0 ? 'negativo' : undefined)
export const tomDaVariacao = (centimos: number): Tom => (centimos > 0 ? 'positivo' : centimos < 0 ? 'negativo' : undefined)

export type LinhaIndicador = { rotulo: string; valor: string; tom?: Tom }
/**
 * Uma parte da composição do valor de um cartão (por baixo do valor): «65% de
 * 1 200,64 € (Plano anterior) — 780,42 €». Sem `percentagem` (ex.: reforço) só
 * mostra a origem e o valor.
 */
export type ParteComposicao = { percentagem?: string; base?: string; origem: string; valor: string }
export type Indicador = {
  id: string
  rotulo: string
  /** Texto curto à direita do rótulo, a verde, no cabeçalho do cartão (ex.: «Plano Dezembro 65%»). */
  selo?: string
  valor: string
  tom?: Tom
  linhas: LinhaIndicador[]
  /** Partes que compõem o valor (só no ecrã; ex.: Necessidades e Lazer dos rendimentos). */
  composicao?: ParteComposicao[]
}

export type Formatar = (centimos: number, sigla: string) => string

/** Valor total de uma conta: saldo + valor atual (contas de investimento incluem a carteira). */
export function valorTotalDaConta(conta: Conta): number {
  return ehContaInvestimento(conta) ? conta.valor + (conta.valor_atual ?? 0) : conta.valor
}

/** Total de cada categoria de conta (0 quando não há contas dessa categoria). */
export function totaisPorTipoDeConta(contas: Conta[]): Record<string, number> {
  const totais: Record<string, number> = {}
  for (const tipo of ORDEM_TIPOS_CONTA) totais[tipo] = 0
  for (const conta of contas) totais[conta.tipo_de_conta] = (totais[conta.tipo_de_conta] ?? 0) + valorTotalDaConta(conta)
  return totais
}

/** Nome traduzido de uma categoria de conta (o próprio valor se não houver tradução). */
export function nomeDoTipoDeConta(tipo: string): string {
  const chave = {
    Ordem: 'contas.tipoOrdem',
    Carteira: 'contas.tipoCarteira',
    Poupança: 'contas.tipoPoupanca',
    Investimento: 'contas.tipoInvestimento',
    Refeição: 'contas.tipoRefeicao',
  }[tipo] as ChaveMensagem | undefined
  return chave ? t(chave) : tipo
}

/** Contas ordenadas por categoria e, dentro de cada uma, pelo nome. */
export function ordenarContasPorTipo(contas: Conta[]): Conta[] {
  const ordem = (tipo: string) => {
    const i = ORDEM_TIPOS_CONTA.indexOf(tipo)
    return i < 0 ? ORDEM_TIPOS_CONTA.length : i
  }
  return [...contas].sort((a, b) => ordem(a.tipo_de_conta) - ordem(b.tipo_de_conta) || a.nome.localeCompare(b.nome))
}

export type GrupoDeContas = { chave: string; titulo: string; cor: string; contas: Conta[] }

/** Grupos de contas por categoria (só as categorias com contas). */
export function gruposPorTipo(contas: Conta[]): GrupoDeContas[] {
  const ordenadas = ordenarContasPorTipo(contas)
  const tipos = [...new Set(ordenadas.map((c) => c.tipo_de_conta))]
  return tipos.map((tipo) => {
    const doTipo = ordenadas.filter((c) => c.tipo_de_conta === tipo)
    return { chave: tipo, titulo: `${nomeDoTipoDeConta(tipo)} (${doTipo.length})`, cor: corDoTipoHex(tipo), contas: doTipo }
  })
}

/** Parte de `valor` em `total`, em % com uma casa decimal («—» com total 0). */
export function percentagem(valor: number, total: number): string {
  if (!total) return '—'
  return `${((valor / total) * 100).toFixed(1).replace('.', ',')}%`
}

/**
 * Poupança / Investimento: o total das contas Poupança (saldo e, nas Poupança
 * Investimento, a carteira) e o total investido (contas de Investimento: saldo +
 * carteira). O valor do cartão é a soma dos dois.
 */
export function poupancaInvestimento(contas: Conta[]): { poupancas: number; investido: number; total: number; existe: boolean } {
  const soma = (tipo: string) =>
    contas.filter((c) => c.tipo_de_conta === tipo).reduce((s, c) => s + valorTotalDaConta(c), 0)
  const poupancas = soma('Poupança')
  const investido = soma('Investimento')
  const existe = contas.some((c) => c.tipo_de_conta === 'Poupança' || c.tipo_de_conta === 'Investimento')
  return { poupancas, investido, total: poupancas + investido, existe }
}

/**
 * Os cartões de indicadores das contas de uma moeda: Total geral (saldo e n.º de
 * contas), Poupança / Investimento (Poupanças e Total investido) e a Conta à Ordem
 * (total, n.º de contas e % do total) — sempre esta, em todas as moedas.
 */
export function indicadoresContas(contas: Conta[], sigla: string, fmt: Formatar): Indicador[] {
  const m = (v: number) => fmt(v, sigla)
  const totais = totaisPorTipoDeConta(contas)
  const totalGeral = contas.reduce((s, c) => s + valorTotalDaConta(c), 0)
  const saldo = contas.reduce((s, c) => s + c.valor, 0)
  const pi = poupancaInvestimento(contas)

  const cartoes: Indicador[] = [
    {
      id: 'total-geral',
      rotulo: t('contas.totalGeral'),
      valor: m(totalGeral),
      tom: tomDoValor(totalGeral),
      linhas: [
        { rotulo: t('comum.saldo'), valor: m(saldo) },
        { rotulo: t('painel.contas'), valor: String(contas.length) },
      ],
    },
  ]
  if (pi.existe) {
    cartoes.push({
      id: 'poupanca-investimento',
      rotulo: t('contas.poupancaInvestimento'),
      valor: m(pi.total),
      tom: tomDoValor(pi.total),
      linhas: [
        { rotulo: t('contas.poupancas'), valor: m(pi.poupancas), tom: tomDoValor(pi.poupancas) },
        { rotulo: t('contas.totalInvestido'), valor: m(pi.investido), tom: tomDoValor(pi.investido) },
      ],
    })
  }
  // Sempre a Conta à Ordem (em todas as moedas, mesmo sem contas à Ordem).
  const ordem = totais.Ordem ?? 0
  cartoes.push({
    id: 'conta-ordem',
    rotulo: nomeDoTipoDeConta('Ordem'),
    valor: m(ordem),
    tom: tomDoValor(ordem),
    linhas: [
      { rotulo: t('painel.contas'), valor: String(contas.filter((c) => c.tipo_de_conta === 'Ordem').length) },
      { rotulo: '%', valor: percentagem(ordem, totalGeral) },
    ],
  })
  return cartoes
}

export type LinhaResumoCategoria = { tipo: string; nome: string; cor: string; contas: number; valor: number; percentagem: string }

/** Resumo por categoria (as 5 categorias, mesmo sem contas): n.º, valor e % do total. */
export function resumoCategorias(contas: Conta[]): { linhas: LinhaResumoCategoria[]; total: number } {
  const totais = totaisPorTipoDeConta(contas)
  const total = contas.reduce((s, c) => s + valorTotalDaConta(c), 0)
  const linhas = Object.entries(totais).map(([tipo, valor]) => ({
    tipo,
    nome: nomeDoTipoDeConta(tipo),
    cor: corDoTipoHex(tipo),
    contas: contas.filter((c) => c.tipo_de_conta === tipo).length,
    valor,
    percentagem: percentagem(valor, total),
  }))
  return { linhas, total }
}
