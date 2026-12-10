/**
 * Dados do «painel dos gastos» (Análise de Gastos), partilhados pelo ecrã e
 * pelo PDF: indicadores, gastos por plano e totais por tipo e por subtipo.
 * Os valores são formatados com `fmt` (no ecrã `formatarDinheiro`, no PDF
 * `formatarMontante`).
 */
import type { Gasto } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { indiceMesAno, nomeDoMes } from '~/utils/formato'
import type { ResumoPlano, TipoCategoria } from '~/utils/plano'
import { percentagem, tomDoValor, type Formatar, type Indicador } from '~/utils/painel-contas'

/** Cores das categorias (bolinha nas tabelas e faixa dos cartões). */
export const CORES_CATEGORIA_GASTO: Record<TipoCategoria, string> = {
  Necessidade: '#2663c7',
  Lazer: '#d98c0d',
  Poupanca: '#1a9966',
}
const COR_OUTRO = '#64748b'

export const corDaCategoriaGasto = (tipo: string): string =>
  CORES_CATEGORIA_GASTO[tipo as TipoCategoria] ?? COR_OUTRO

/** Nome da categoria (tipo de gasto) na língua da app. */
export function nomeDaCategoriaGasto(tipo: string): string {
  if (tipo === 'Necessidade') return t('comum.necessidades')
  if (tipo === 'Lazer') return t('comum.lazer')
  if (tipo === 'Poupanca') return t('comum.poupanca')
  return tipo || '—'
}

export type GastosDoPlano = {
  mes_ano: string
  nome: string
  necessidade: number
  lazer: number
  poupanca: number
  total: number
  n: number
}

/** Os gastos somados por plano (mês), por ordem cronológica. */
export function gastosPorPlano(gastos: Gasto[]): GastosDoPlano[] {
  const mapa = new Map<string, GastosDoPlano>()
  for (const g of gastos) {
    const e = mapa.get(g.mes_ano) ?? {
      mes_ano: g.mes_ano,
      nome: nomeDoMes(g.mes_ano),
      necessidade: 0,
      lazer: 0,
      poupanca: 0,
      total: 0,
      n: 0,
    }
    if (g.tipo_de_gasto === 'Necessidade') e.necessidade += g.valor
    else if (g.tipo_de_gasto === 'Lazer') e.lazer += g.valor
    else if (g.tipo_de_gasto === 'Poupanca') e.poupanca += g.valor
    e.total += g.valor
    e.n += 1
    mapa.set(g.mes_ano, e)
  }
  return [...mapa.values()].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
}

export type TotalAgrupado = { chave: string; nome: string; cor?: string; n: number; valor: number; percentagem: string }

/** Totais (n.º, valor e % do total) por uma chave, do maior para o menor. */
export function totaisAgrupados<T extends { valor: number }>(
  gastos: T[],
  chave: (g: T) => string,
  nome: (k: string) => string = (k) => k || '—',
  cor?: (k: string) => string,
): { linhas: TotalAgrupado[]; total: number; n: number } {
  const mapa = new Map<string, { n: number; valor: number }>()
  for (const g of gastos) {
    const k = chave(g) ?? ''
    const e = mapa.get(k) ?? { n: 0, valor: 0 }
    e.n += 1
    e.valor += g.valor
    mapa.set(k, e)
  }
  const total = gastos.reduce((s, g) => s + g.valor, 0)
  const linhas = [...mapa.entries()]
    .sort((a, b) => b[1].valor - a[1].valor)
    .map(([k, e]) => ({
      chave: k,
      nome: nome(k),
      ...(cor ? { cor: cor(k) } : {}),
      n: e.n,
      valor: e.valor,
      percentagem: percentagem(e.valor, total),
    }))
  return { linhas, total, n: gastos.length }
}

export const totaisPorCategoria = (gastos: Gasto[]) =>
  totaisAgrupados(gastos, (g) => g.tipo_de_gasto, nomeDaCategoriaGasto, corDaCategoriaGasto)

export const totaisPorSubtipo = (gastos: Gasto[]) => totaisAgrupados(gastos, (g) => g.subtipo ?? '')

/**
 * Cartões do painel: **Total gasto** (n.º de gastos, média e maior gasto),
 * **Necessidades** e **Lazer** (% do total e n.º; com um só plano escolhido,
 * também o orçado e o disponível, de `calcularPlanos`) e **Poupança** só se
 * houver gastos de Poupança.
 */
export function indicadoresGastos(
  gastos: Gasto[],
  sigla: string,
  fmt: Formatar,
  resumo?: ResumoPlano | null,
  compacto = false,
): Indicador[] {
  if (compacto) return indicadoresGastosCompactos(gastos, sigla, fmt, resumo)
  const total = gastos.reduce((s, g) => s + g.valor, 0)
  const maior = gastos.reduce<Gasto | null>((m, g) => (!m || g.valor > m.valor ? g : m), null)
  const cartoes: Indicador[] = [
    {
      id: 'total-gasto',
      rotulo: t('gastos.totalGasto'),
      valor: fmt(total, sigla),
      linhas: [
        { rotulo: t('gastos.numeroGastos'), valor: String(gastos.length) },
        { rotulo: t('gastos.mediaPorGasto'), valor: fmt(gastos.length ? Math.round(total / gastos.length) : 0, sigla) },
        ...(maior ? [{ rotulo: t('gastos.maiorGasto'), valor: `${maior.descricao} · ${fmt(maior.valor, sigla)}` }] : []),
      ],
    },
  ]
  const categorias: { tipo: TipoCategoria; id: string; rotulo: string }[] = [
    { tipo: 'Necessidade', id: 'necessidade', rotulo: t('comum.necessidades') },
    { tipo: 'Lazer', id: 'lazer', rotulo: t('comum.lazer') },
    { tipo: 'Poupanca', id: 'poupanca', rotulo: t('comum.poupanca') },
  ]
  for (const c of categorias) {
    const daCategoria = gastos.filter((g) => g.tipo_de_gasto === c.tipo)
    const valor = daCategoria.reduce((s, g) => s + g.valor, 0)
    if (c.tipo === 'Poupanca' && !daCategoria.length) continue
    const linhas = [
      { rotulo: t('gastos.doTotal'), valor: percentagem(valor, total) },
      { rotulo: t('gastos.numeroGastos'), valor: String(daCategoria.length) },
    ]
    const cat = resumo?.categorias.find((x) => x.tipo === c.tipo)
    if (cat && c.tipo !== 'Poupanca') {
      linhas.push({ rotulo: t('gastos.orcado'), valor: fmt(cat.orcado, sigla) })
      linhas.push({ rotulo: t('gastos.disponivel'), valor: fmt(cat.restante, sigla), ...(tomDoValor(cat.restante) ? { tom: tomDoValor(cat.restante) } : {}) })
    }
    cartoes.push({ id: c.id, rotulo: c.rotulo, valor: fmt(valor, sigla), linhas })
  }
  return cartoes
}

/**
 * Indicadores **compactos** (página Gastos): um valor por cartão e só o
 * essencial. Total gasto: o n.º de gastos. Necessidades e Lazer: a % do total e,
 * com um só plano, o **disponível** (verde/vermelho). Poupança só com gastos
 * dela. A média, o maior gasto, o n.º por categoria e o orçado ficam na Análise
 * e no PDF.
 */
function indicadoresGastosCompactos(
  gastos: Gasto[],
  sigla: string,
  fmt: Formatar,
  resumo?: ResumoPlano | null,
): Indicador[] {
  const total = gastos.reduce((s, g) => s + g.valor, 0)
  const cartoes: Indicador[] = [
    {
      id: 'total-gasto',
      rotulo: t('gastos.totalGasto'),
      valor: fmt(total, sigla),
      linhas: [{ rotulo: t('gastos.numeroGastos'), valor: String(gastos.length) }],
    },
  ]
  const categorias: { tipo: TipoCategoria; id: string; rotulo: string }[] = [
    { tipo: 'Necessidade', id: 'necessidade', rotulo: t('comum.necessidades') },
    { tipo: 'Lazer', id: 'lazer', rotulo: t('comum.lazer') },
    { tipo: 'Poupanca', id: 'poupanca', rotulo: t('comum.poupanca') },
  ]
  for (const c of categorias) {
    const daCategoria = gastos.filter((g) => g.tipo_de_gasto === c.tipo)
    if (c.tipo === 'Poupanca' && !daCategoria.length) continue
    const valor = daCategoria.reduce((s, g) => s + g.valor, 0)
    const linhas: Indicador['linhas'] = [{ rotulo: t('gastos.doTotal'), valor: percentagem(valor, total) }]
    const cat = resumo?.categorias.find((x) => x.tipo === c.tipo)
    if (cat && c.tipo !== 'Poupanca') {
      const tom = tomDoValor(cat.restante)
      linhas.push({ rotulo: t('gastos.disponivel'), valor: fmt(cat.restante, sigla), ...(tom ? { tom } : {}) })
    }
    cartoes.push({ id: c.id, rotulo: c.rotulo, valor: fmt(valor, sigla), linhas })
  }
  return cartoes
}
