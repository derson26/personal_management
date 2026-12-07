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
import { formatarPercentagem, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { calcularPlanos, distribuirPorPercentagens, percentagensPorPlano, type TipoCategoria } from '~/utils/plano'
import { percentagem, type Formatar, type Indicador } from '~/utils/painel-contas'
import { CORES_CATEGORIA_GASTO, totaisAgrupados } from '~/utils/painel-gastos'

export type RendimentosDoPlano = {
  mes_ano: string
  nome: string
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
    if (!mes || mes_ano === mes) grupo(mes_ano).transferido += v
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

export const corDaCategoriaRendimento = (tipo: TipoCategoria): string => CORES_CATEGORIA_GASTO[tipo]

export const totaisPorTipoDeRendimento = (rendimentos: Rendimento[]) =>
  totaisAgrupados(rendimentos, (x) => x.tipo_de_rendimento)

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

/**
 * Cartões: **Total de rendimento** (registados + transferido + reforços, com o
 * n.º e o maior rendimento) e **Necessidades**, **Lazer** e **Poupança** (a
 * repartição, com a parte registada, a transferida, o reforço e a % do total).
 * Com um só plano escolhido (`plano`), o cabeçalho das categorias leva à direita
 * a percentagem do plano («Plano Dezembro 65%»).
 */
export function indicadoresRendimentos(
  rendimentos: Rendimento[],
  porPlano: RendimentosDoPlano[],
  reparticao: Reparticao,
  sigla: string,
  fmt: Formatar,
  plano?: PlanoDoSelo | null,
): Indicador[] {
  const registados = porPlano.reduce((s, p) => s + p.registados, 0)
  const transferido = porPlano.reduce((s, p) => s + p.transferido, 0)
  const reforco = porPlano.reduce((s, p) => s + p.reforco, 0)
  const total = registados + transferido + reforco
  const maior = rendimentos.reduce<Rendimento | null>((m, r) => (!m || r.valor > m.valor ? r : m), null)
  const cartoes: Indicador[] = [
    {
      id: 'total-rendimento',
      rotulo: t('rendimentos.totalRendimento'),
      valor: fmt(total, sigla),
      linhas: [
        { rotulo: t('rendimentos.registadosCurto'), valor: fmt(registados, sigla) },
        { rotulo: t('rendimentos.transferidoCurto'), valor: fmt(transferido, sigla) },
        { rotulo: t('comum.reforco'), valor: fmt(reforco, sigla) },
        { rotulo: t('rendimentos.numeroRendimentos'), valor: String(rendimentos.length) },
        ...(maior ? [{ rotulo: t('rendimentos.maiorRendimento'), valor: `${maior.descricao} · ${fmt(maior.valor, sigla)}` }] : []),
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
