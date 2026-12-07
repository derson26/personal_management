/**
 * Dados do «painel dos rendimentos» (Análise de Rendimentos), partilhados pelo
 * ecrã e pelo PDF: indicadores, rendimentos por plano (registados + reforços),
 * repartição por categoria e totais por tipo e por conta. Os valores são
 * formatados com `fmt` (no ecrã `formatarDinheiro`, no PDF `formatarMontante`).
 * O rendimento transferido do plano anterior não entra (como nas análises).
 */
import type { Conta, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { indiceMesAno, nomeDoMes } from '~/utils/formato'
import { distribuirPorPercentagens, percentagensPorPlano, type TipoCategoria } from '~/utils/plano'
import { percentagem, type Formatar, type Indicador } from '~/utils/painel-contas'
import { CORES_CATEGORIA_GASTO, totaisAgrupados } from '~/utils/painel-gastos'

export type RendimentosDoPlano = {
  mes_ano: string
  nome: string
  n: number
  registados: number
  reforco: number
  total: number
}

/**
 * Por plano (só os da moeda `sigla`): rendimentos registados + reforços de
 * Necessidade e Lazer (`Percentagem_Plano.reforco_*`). Um plano só com reforço
 * também aparece. Com `mes`, só esse plano.
 */
export function rendimentosPorPlano(
  rendimentos: Rendimento[],
  planos: Plano[],
  percentagens: PercentagensPlano[],
  sigla: string,
  mes?: string,
): RendimentosDoPlano[] {
  const mapa = new Map<string, RendimentosDoPlano>()
  const grupo = (mes_ano: string) => {
    let g = mapa.get(mes_ano)
    if (!g) {
      g = { mes_ano, nome: nomeDoMes(mes_ano), n: 0, registados: 0, reforco: 0, total: 0 }
      mapa.set(mes_ano, g)
    }
    return g
  }
  for (const r of rendimentos) {
    const g = grupo(r.mes_ano)
    g.n += 1
    g.registados += r.valor
  }
  const porPlano = percentagensPorPlano(percentagens)
  for (const plano of planos) {
    if (plano.sigla_da_moeda !== sigla || (mes && plano.mes_ano !== mes)) continue
    const perc = porPlano[plano.id_plano]
    if (!perc) continue
    const reforco = Math.max(perc.reforco_necessidade ?? 0, 0) + Math.max(perc.reforco_lazer ?? 0, 0)
    if (reforco > 0) grupo(plano.mes_ano).reforco += reforco
  }
  for (const g of mapa.values()) g.total = g.registados + g.reforco
  return [...mapa.values()].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
}

export type Reparticao = Record<TipoCategoria, { registado: number; reforco: number; total: number }>

/**
 * Repartição por categoria: os rendimentos registados divididos pelas
 * percentagens do seu plano (os «Por Categoria» vão inteiros para a categoria
 * escolhida) e os reforços de Necessidade e Lazer dos planos.
 */
export function reparticaoPorCategoria(
  rendimentos: Rendimento[],
  planos: Plano[],
  percentagens: PercentagensPlano[],
  sigla: string,
  mes?: string,
): Reparticao {
  const r: Reparticao = {
    Necessidade: { registado: 0, reforco: 0, total: 0 },
    Lazer: { registado: 0, reforco: 0, total: 0 },
    Poupanca: { registado: 0, reforco: 0, total: 0 },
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
  }
  for (const c of Object.values(r)) c.total = c.registado + c.reforco
  return r
}

export const corDaCategoriaRendimento = (tipo: TipoCategoria): string => CORES_CATEGORIA_GASTO[tipo]

export const totaisPorTipoDeRendimento = (rendimentos: Rendimento[]) =>
  totaisAgrupados(rendimentos, (x) => x.tipo_de_rendimento)

export function totaisPorConta(rendimentos: Rendimento[], contas: Conta[]) {
  const nomes = new Map(contas.map((c) => [String(c.id_conta), c.nome]))
  return totaisAgrupados(rendimentos, (x) => String(x.id_conta), (k) => nomes.get(k) ?? '—')
}

/**
 * Cartões: **Total de rendimento** (registados + reforços, com o n.º e o maior
 * rendimento) e **Necessidades**, **Lazer** e **Poupança** (a repartição, com a
 * parte registada, o reforço e a % do total).
 */
export function indicadoresRendimentos(
  rendimentos: Rendimento[],
  porPlano: RendimentosDoPlano[],
  reparticao: Reparticao,
  sigla: string,
  fmt: Formatar,
): Indicador[] {
  const registados = porPlano.reduce((s, p) => s + p.registados, 0)
  const reforco = porPlano.reduce((s, p) => s + p.reforco, 0)
  const total = registados + reforco
  const maior = rendimentos.reduce<Rendimento | null>((m, r) => (!m || r.valor > m.valor ? r : m), null)
  const cartoes: Indicador[] = [
    {
      id: 'total-rendimento',
      rotulo: t('rendimentos.totalRendimento'),
      valor: fmt(total, sigla),
      linhas: [
        { rotulo: t('rendimentos.registadosCurto'), valor: fmt(registados, sigla) },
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
      valor: fmt(v.total, sigla),
      linhas: [
        { rotulo: t('rendimentos.registadosCurto'), valor: fmt(v.registado, sigla) },
        ...(c.tipo !== 'Poupanca' ? [{ rotulo: t('comum.reforco'), valor: fmt(v.reforco, sigla) }] : []),
        { rotulo: t('gastos.doTotal'), valor: percentagem(v.total, total) },
      ],
    })
  }
  return cartoes
}
