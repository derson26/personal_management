/**
 * Dados do «painel dos rendimentos» (Análise de Rendimentos), partilhados pelo
 * ecrã e pelo PDF: indicadores, rendimentos por plano (registados + reforços),
 * repartição por categoria e totais por tipo e por conta. Os valores são
 * formatados com `fmt` (no ecrã `formatarDinheiro`, no PDF `formatarMontante`).
 * Inclui o rendimento **transferido do plano anterior** (a sobra de Necessidade +
 * Lazer, calculada por `calcularPlanos`; não é uma linha da BD), repartido pelas
 * percentagens do plano que o recebe.
 */
import type { Conta, Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { rotuloTipoRendimento } from '~/utils/dominio'
import { formatarPercentagem, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { calcularPlanos, distribuirPorPercentagens, percentagensPorPlano, type TipoCategoria } from '~/utils/plano'
import { percentagem, type Formatar, type Indicador } from '~/utils/painel-contas'
import { CORES_CATEGORIA_GASTO, totaisAgrupados } from '~/utils/painel-gastos'

export type RendimentosDoPlano = {
  mes_ano: string
  nome: string
  /** N.º de rendimentos: os registados e o transferido do plano anterior (conta como 1). */
  n: number
  registados: number
  /** Transferido do plano anterior (sobra de Necessidade + Lazer). */
  transferido: number
  reforco: number
  total: number
}

/** Transferido do plano anterior, por `mes_ano`, dos planos da moeda `sigla` (só > 0). */
export function transferidoPorPlano(
  planos: Plano[],
  percentagens: PercentagensPlano[],
  rendimentos: Rendimento[],
  gastos: Gasto[],
  sigla: string,
): Record<string, number> {
  const resumos = calcularPlanos(planos, percentagens, rendimentos, gastos)
  const r: Record<string, number> = {}
  for (const plano of planos) {
    if (plano.sigla_da_moeda !== sigla) continue
    const v = resumos[plano.id_plano]?.rendimentoTransferido ?? 0
    if (v > 0) r[plano.mes_ano] = v
  }
  return r
}

/**
 * Por plano (só os da moeda `sigla`): rendimentos registados + transferido do
 * plano anterior + reforços de Necessidade e Lazer (`Percentagem_Plano.reforco_*`).
 * Um plano só com transferido ou reforço também aparece. Com `mes`, só esse plano.
 */
export function rendimentosPorPlano(
  rendimentos: Rendimento[],
  planos: Plano[],
  percentagens: PercentagensPlano[],
  sigla: string,
  mes: string | undefined,
  transferidos: Record<string, number> = {},
): RendimentosDoPlano[] {
  const mapa = new Map<string, RendimentosDoPlano>()
  const grupo = (mes_ano: string) => {
    let g = mapa.get(mes_ano)
    if (!g) {
      g = { mes_ano, nome: nomeDoMes(mes_ano), n: 0, registados: 0, transferido: 0, reforco: 0, total: 0 }
      mapa.set(mes_ano, g)
    }
    return g
  }
  for (const r of rendimentos) {
    const g = grupo(r.mes_ano)
    g.n += 1
    g.registados += r.valor
  }
  for (const [mes_ano, v] of Object.entries(transferidos)) {
    if (!mes || mes_ano === mes) {
      const g = grupo(mes_ano)
      g.transferido += v
      g.n += 1
    }
  }
  const porPlano = percentagensPorPlano(percentagens)
  for (const plano of planos) {
    if (plano.sigla_da_moeda !== sigla || (mes && plano.mes_ano !== mes)) continue
    const perc = porPlano[plano.id_plano]
    if (!perc) continue
    const reforco = Math.max(perc.reforco_necessidade ?? 0, 0) + Math.max(perc.reforco_lazer ?? 0, 0)
    if (reforco > 0) grupo(plano.mes_ano).reforco += reforco
  }
  for (const g of mapa.values()) g.total = g.registados + g.transferido + g.reforco
  return [...mapa.values()].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
}

export type Reparticao = Record<TipoCategoria, { registado: number; transferido: number; reforco: number; total: number }>

/**
 * Repartição por categoria: os rendimentos registados divididos pelas
 * percentagens do seu plano (os «Por Categoria» vão inteiros para a categoria
 * escolhida), o transferido do plano anterior (pelas percentagens do plano que
 * o recebe) e os reforços de Necessidade e Lazer dos planos.
 */
export function reparticaoPorCategoria(
  rendimentos: Rendimento[],
  planos: Plano[],
  percentagens: PercentagensPlano[],
  sigla: string,
  mes: string | undefined,
  transferidos: Record<string, number> = {},
): Reparticao {
  const r: Reparticao = {
    Necessidade: { registado: 0, transferido: 0, reforco: 0, total: 0 },
    Lazer: { registado: 0, transferido: 0, reforco: 0, total: 0 },
    Poupanca: { registado: 0, transferido: 0, reforco: 0, total: 0 },
  }
  const porPlano = percentagensPorPlano(percentagens)
  for (const x of rendimentos) {
    if (x.categoria) {
      r[x.categoria].registado += x.valor
      continue
    }
    const perc = porPlano[`${x.mes_ano}|${x.sigla_da_moeda}`]
    if (!perc) continue
    const [n, l, p] = distribuirPorPercentagens(x.valor, [perc.percentagem_necessidade, perc.percentagem_lazer, perc.percentagem_poupanca])
    r.Necessidade.registado += n!
    r.Lazer.registado += l!
    r.Poupanca.registado += p!
  }
  for (const plano of planos) {
    if (plano.sigla_da_moeda !== sigla || (mes && plano.mes_ano !== mes)) continue
    const perc = porPlano[plano.id_plano]
    if (!perc) continue
    r.Necessidade.reforco += Math.max(perc.reforco_necessidade ?? 0, 0)
    r.Lazer.reforco += Math.max(perc.reforco_lazer ?? 0, 0)
    const transferido = transferidos[plano.mes_ano] ?? 0
    if (transferido > 0) {
      const [n, l, p] = distribuirPorPercentagens(transferido, [perc.percentagem_necessidade, perc.percentagem_lazer, perc.percentagem_poupanca])
      r.Necessidade.transferido += n!
      r.Lazer.transferido += l!
      r.Poupanca.transferido += p!
    }
  }
  for (const c of Object.values(r)) c.total = c.registado + c.transferido + c.reforco
  return r
}

/** Uma parte da composição de uma categoria (em cêntimos e percentagem decimal). */
export type ParteCategoria = {
  tipo: 'transferido' | 'registado' | 'categoria' | 'reforco'
  /** Percentagem do plano (decimal, ex.: 0.65); sem ela no reforço. */
  percentagem?: number
  /** Valor de que se tira a percentagem (o rendimento ou o transferido inteiro). */
  base?: number
  /** A descrição do rendimento (ou o tipo, sem descrição); vazio no transferido e no reforço. */
  descricao: string
  mes_ano: string
  valor: number
}

export type ComposicaoCategorias = Record<TipoCategoria, ParteCategoria[]>

/**
 * As partes que compõem o total de Necessidades, Lazer e Poupança, com as mesmas contas
 * de `reparticaoPorCategoria` (a soma das partes dá o total do cartão): o
 * transferido do plano anterior e cada rendimento registado (a percentagem do
 * plano sobre o valor), os «Por Categoria» (100%) e o reforço do plano (a
 * Poupança não tem reforço). Por
 * plano (ordem do mês): transferido, registados, «Por Categoria», reforço. As
 * partes a 0 não entram.
 */
export function composicaoPorCategoria(
  rendimentos: Rendimento[],
  planos: Plano[],
  percentagens: PercentagensPlano[],
  sigla: string,
  mes: string | undefined,
  transferidos: Record<string, number> = {},
): ComposicaoCategorias {
  const r: ComposicaoCategorias = { Necessidade: [], Lazer: [], Poupanca: [] }
  const porPlano = percentagensPorPlano(percentagens)
  const ordem = { transferido: 0, registado: 1, categoria: 2, reforco: 3 }
  const juntar = (cat: TipoCategoria, parte: ParteCategoria) => {
    if (parte.valor !== 0) r[cat].push(parte)
  }
  for (const x of rendimentos) {
    const descricao = x.descricao?.trim() || rotuloTipoRendimento(x.tipo_de_rendimento, t)
    if (x.categoria) {
      juntar(x.categoria, { tipo: 'categoria', percentagem: 1, base: x.valor, descricao, mes_ano: x.mes_ano, valor: x.valor })
      continue
    }
    const perc = porPlano[`${x.mes_ano}|${x.sigla_da_moeda}`]
    if (!perc) continue
    const [n, l, p] = distribuirPorPercentagens(x.valor, [perc.percentagem_necessidade, perc.percentagem_lazer, perc.percentagem_poupanca])
    juntar('Necessidade', { tipo: 'registado', percentagem: perc.percentagem_necessidade, base: x.valor, descricao, mes_ano: x.mes_ano, valor: n! })
    juntar('Lazer', { tipo: 'registado', percentagem: perc.percentagem_lazer, base: x.valor, descricao, mes_ano: x.mes_ano, valor: l! })
    juntar('Poupanca', { tipo: 'registado', percentagem: perc.percentagem_poupanca, base: x.valor, descricao, mes_ano: x.mes_ano, valor: p! })
  }
  for (const plano of planos) {
    if (plano.sigla_da_moeda !== sigla || (mes && plano.mes_ano !== mes)) continue
    const perc = porPlano[plano.id_plano]
    if (!perc) continue
    const transferido = transferidos[plano.mes_ano] ?? 0
    if (transferido > 0) {
      const [n, l, p] = distribuirPorPercentagens(transferido, [perc.percentagem_necessidade, perc.percentagem_lazer, perc.percentagem_poupanca])
      juntar('Necessidade', { tipo: 'transferido', percentagem: perc.percentagem_necessidade, base: transferido, descricao: '', mes_ano: plano.mes_ano, valor: n! })
      juntar('Lazer', { tipo: 'transferido', percentagem: perc.percentagem_lazer, base: transferido, descricao: '', mes_ano: plano.mes_ano, valor: l! })
      juntar('Poupanca', { tipo: 'transferido', percentagem: perc.percentagem_poupanca, base: transferido, descricao: '', mes_ano: plano.mes_ano, valor: p! })
    }
    juntar('Necessidade', { tipo: 'reforco', descricao: '', mes_ano: plano.mes_ano, valor: Math.max(perc.reforco_necessidade ?? 0, 0) })
    juntar('Lazer', { tipo: 'reforco', descricao: '', mes_ano: plano.mes_ano, valor: Math.max(perc.reforco_lazer ?? 0, 0) })
  }
  for (const lista of Object.values(r)) {
    lista.sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano) || ordem[a.tipo] - ordem[b.tipo])
  }
  return r
}

/**
 * Texto das partes para o cartão: «65%», «1 200,64 €», «Plano anterior» (com
 * vários planos, também o mês: «Plano anterior · Dezembro 2026») e o valor.
 */
export function partesParaCartao(partes: ParteCategoria[], sigla: string, fmt: Formatar, variosPlanos: boolean) {
  return partes.map((p) => {
    const origem = p.tipo === 'transferido' ? t('rendimentos.planoAnterior') : p.tipo === 'reforco' ? t('rendimentos.reforcoPlano') : p.descricao
    return {
      ...(p.percentagem !== undefined && p.base !== undefined
        ? { percentagem: formatarPercentagem(p.percentagem), base: fmt(p.base, sigla) }
        : {}),
      origem: variosPlanos ? `${origem} · ${nomeDoMes(p.mes_ano)}` : origem,
      valor: fmt(p.valor, sigla),
    }
  })
}

export const corDaCategoriaRendimento = (tipo: TipoCategoria): string => CORES_CATEGORIA_GASTO[tipo]

export const totaisPorTipoDeRendimento = (rendimentos: Rendimento[]) =>
  totaisAgrupados(rendimentos, (x) => x.tipo_de_rendimento, (k) => rotuloTipoRendimento(k, t))

export function totaisPorConta(rendimentos: Rendimento[], contas: Conta[]) {
  const nomes = new Map(contas.map((c) => [String(c.id_conta), c.nome]))
  return totaisAgrupados(rendimentos, (x) => String(x.id_conta), (k) => nomes.get(k) ?? '—')
}

/** O plano escolhido (um só) e as suas percentagens, para o selo dos cartões. */
export type PlanoDoSelo = { mes_ano: string; percentagens: PercentagensPlano }

/** «Plano Dezembro 65%»: o mês do plano (sem o ano) e a percentagem da categoria. */
export function seloDoPlano(plano: PlanoDoSelo, tipo: TipoCategoria): string {
  const p = plano.percentagens
  const valor = tipo === 'Necessidade' ? p.percentagem_necessidade : tipo === 'Lazer' ? p.percentagem_lazer : p.percentagem_poupanca
  const mes = nomeDoMes(plano.mes_ano).replace(/\s*\d{4}$/, '')
  return `${t('comum.plano')} ${mes} ${formatarPercentagem(valor)}`
}

/** N.º de rendimentos do painel: os registados mais um por plano com transferido. */
export const numeroDeRendimentos = (porPlano: RendimentosDoPlano[]): number => porPlano.reduce((s, p) => s + p.n, 0)

/**
 * Cartões: **Total de rendimento** (registados + transferido + reforços e o n.º,
 * que conta o transferido do plano anterior) e **Necessidades**, **Lazer** e **Poupança** (a
 * repartição, com a parte registada, a transferida, o reforço e a % do total).
 * Com um só plano escolhido (`plano`), o cabeçalho das categorias leva à direita
 * a percentagem do plano («Plano Dezembro 65%»).
 */
export function indicadoresRendimentos(
  porPlano: RendimentosDoPlano[],
  reparticao: Reparticao,
  sigla: string,
  fmt: Formatar,
  plano?: PlanoDoSelo | null,
  compacto = false,
): Indicador[] {
  const registados = porPlano.reduce((s, p) => s + p.registados, 0)
  const transferido = porPlano.reduce((s, p) => s + p.transferido, 0)
  const reforco = porPlano.reduce((s, p) => s + p.reforco, 0)
  const total = registados + transferido + reforco
  if (compacto) return indicadoresCompactos(reparticao, sigla, fmt, plano, { registados, transferido, reforco, total, n: numeroDeRendimentos(porPlano) })
  const cartoes: Indicador[] = [
    {
      id: 'total-rendimento',
      rotulo: t('rendimentos.totalRendimento'),
      valor: fmt(total, sigla),
      linhas: [
        { rotulo: t('rendimentos.registadosCurto'), valor: fmt(registados, sigla) },
        { rotulo: t('rendimentos.transferidoCurto'), valor: fmt(transferido, sigla) },
        { rotulo: t('comum.reforco'), valor: fmt(reforco, sigla) },
        { rotulo: t('rendimentos.numeroRendimentos'), valor: String(numeroDeRendimentos(porPlano)) },
      ],
    },
  ]
  const categorias: { tipo: TipoCategoria; id: string; rotulo: string }[] = [
    { tipo: 'Necessidade', id: 'necessidade', rotulo: t('comum.necessidades') },
    { tipo: 'Lazer', id: 'lazer', rotulo: t('comum.lazer') },
    { tipo: 'Poupanca', id: 'poupanca', rotulo: t('comum.poupanca') },
  ]
  for (const c of categorias) {
    const v = reparticao[c.tipo]
    cartoes.push({
      id: c.id,
      rotulo: c.rotulo,
      ...(plano ? { selo: seloDoPlano(plano, c.tipo) } : {}),
      valor: fmt(v.total, sigla),
      linhas: [
        { rotulo: t('rendimentos.registadosCurto'), valor: fmt(v.registado, sigla) },
        { rotulo: t('rendimentos.transferidoCurto'), valor: fmt(v.transferido, sigla) },
        ...(c.tipo !== 'Poupanca' ? [{ rotulo: t('comum.reforco'), valor: fmt(v.reforco, sigla) }] : []),
        { rotulo: t('gastos.doTotal'), valor: percentagem(v.total, total) },
      ],
    })
  }
  return cartoes
}

/**
 * Indicadores **compactos** (página Rendimentos): um valor por cartão e só o
 * essencial por baixo. Total: o n.º de rendimentos e a composição (registados,
 * transferido e reforço) só com as partes que não são zero — e só quando há mais
 * do que uma, senão repetiria o total. Categorias: a % do total (e o selo do
 * plano). O detalhe completo fica na Análise e no PDF.
 */
function indicadoresCompactos(
  reparticao: Reparticao,
  sigla: string,
  fmt: Formatar,
  plano: PlanoDoSelo | null | undefined,
  soma: { registados: number; transferido: number; reforco: number; total: number; n: number },
): Indicador[] {
  const partes = [
    { rotulo: t('rendimentos.registadosCurto'), valor: soma.registados },
    { rotulo: t('rendimentos.transferidoCurto'), valor: soma.transferido },
    { rotulo: t('comum.reforco'), valor: soma.reforco },
  ].filter((p) => p.valor !== 0)
  const cartoes: Indicador[] = [
    {
      id: 'total-rendimento',
      rotulo: t('rendimentos.totalRendimento'),
      valor: fmt(soma.total, sigla),
      linhas: [
        { rotulo: t('rendimentos.numeroRendimentos'), valor: String(soma.n) },
        ...(partes.length > 1 ? partes.map((p) => ({ rotulo: p.rotulo, valor: fmt(p.valor, sigla) })) : []),
      ],
    },
  ]
  const categorias: { tipo: TipoCategoria; id: string; rotulo: string }[] = [
    { tipo: 'Necessidade', id: 'necessidade', rotulo: t('comum.necessidades') },
    { tipo: 'Lazer', id: 'lazer', rotulo: t('comum.lazer') },
    { tipo: 'Poupanca', id: 'poupanca', rotulo: t('comum.poupanca') },
  ]
  for (const c of categorias) {
    const v = reparticao[c.tipo]
    cartoes.push({
      id: c.id,
      rotulo: c.rotulo,
      ...(plano ? { selo: seloDoPlano(plano, c.tipo) } : {}),
      valor: fmt(v.total, sigla),
      linhas: [{ rotulo: t('gastos.doTotal'), valor: percentagem(v.total, soma.total) }],
    })
  }
  return cartoes
}
