/**
 * Cálculo do orçamento de cada plano (fonte única para o painel, a lista de
 * planos e o histórico de rendimentos).
 *
 * Rendimento do plano = rendimentos registados + **rendimento transferido do
 * plano anterior**. O transferido é o que sobrou de Necessidade e Lazer no
 * plano anterior (só as categorias com sobra positiva). A Poupança não passa
 * para o plano seguinte: assume-se que fica guardada.
 *
 * O total é distribuído pelas percentagens do plano. Exemplo: transferidos
 * 100 € para um plano com Necessidade 50 %, Lazer 10 % e Poupança 40 % dão
 * 50 €, 10 € e 40 €.
 */
import type { Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { indiceMesAno } from './formato'

export type TipoCategoria = 'Necessidade' | 'Lazer' | 'Poupanca'
export const TIPOS_CATEGORIA: TipoCategoria[] = ['Necessidade', 'Lazer', 'Poupanca']

export type ResumoCategoria = {
  tipo: TipoCategoria
  /** Percentagem do plano (0–1). */
  percentagem: number
  /** Parte do rendimento total (registado + transferido) para esta categoria. */
  base: number
  reforco: number
  gasto: number
  /** base + reforço */
  orcado: number
  /** orçado − gasto (pode ser negativo) */
  restante: number
  /** 0–100, para a barra de progresso. */
  progresso: number
}

export type ResumoPlano = {
  mes_ano: string
  percentagens: PercentagensPlano | null
  rendimentoRegistado: number
  /** Sobra de Necessidade + Lazer do plano anterior. */
  rendimentoTransferido: number
  rendimentoTotal: number
  /** Vazio quando o plano ainda não tem percentagens. */
  categorias: ResumoCategoria[]
  /** O que este plano passa ao plano seguinte (sobras positivas de Necessidade e Lazer). */
  sobraTransferivel: number
}

/** Últimas percentagens registadas por mês (a primeira linha de cada mês na lista). */
export function percentagensPorMes(percentagens: PercentagensPlano[]): Record<string, PercentagensPlano> {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of percentagens) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
}

function somarPorMes<T extends { mes_ano: string; valor: number }>(linhas: T[]): Record<string, number> {
  const mapa: Record<string, number> = {}
  for (const l of linhas) mapa[l.mes_ano] = (mapa[l.mes_ano] ?? 0) + l.valor
  return mapa
}

function categoria(
  tipo: TipoCategoria,
  percentagem: number,
  rendimentoTotal: number,
  reforco: number,
  gasto: number,
): ResumoCategoria {
  const base = Math.round(percentagem * rendimentoTotal)
  const orcado = base + reforco
  const restante = orcado - gasto
  return {
    tipo,
    percentagem,
    base,
    reforco,
    gasto,
    orcado,
    restante,
    progresso: orcado > 0 ? Math.max(0, Math.min(100, (restante / orcado) * 100)) : 0,
  }
}

/**
 * Resumo de todos os planos, por `mes_ano`. Os planos são percorridos por
 * ordem cronológica: cada um recebe a sobra (Necessidade + Lazer) do anterior.
 * Um plano sem percentagens não distribui nada e não passa nada ao seguinte.
 */
export function calcularPlanos(
  planos: Plano[],
  percentagens: PercentagensPlano[],
  rendimentos: Rendimento[],
  gastos: Gasto[],
): Record<string, ResumoPlano> {
  const porMes = percentagensPorMes(percentagens)
  const rendimentoPorMes = somarPorMes(rendimentos)
  const gastoPorMesTipo: Record<string, Record<string, number>> = {}
  for (const g of gastos) {
    const porTipo = (gastoPorMesTipo[g.mes_ano] ??= {})
    porTipo[g.tipo_de_gasto] = (porTipo[g.tipo_de_gasto] ?? 0) + g.valor
  }

  const cronologicos = [...planos].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
  const resumos: Record<string, ResumoPlano> = {}
  let transferir = 0

  for (const plano of cronologicos) {
    const perc = porMes[plano.mes_ano] ?? null
    const rendimentoRegistado = rendimentoPorMes[plano.mes_ano] ?? 0
    const rendimentoTransferido = transferir
    const rendimentoTotal = rendimentoRegistado + rendimentoTransferido
    const gastosDoMes = gastoPorMesTipo[plano.mes_ano] ?? {}

    const categorias = perc
      ? [
          categoria('Necessidade', perc.percentagem_necessidade, rendimentoTotal, perc.reforco_necessidade ?? 0, gastosDoMes.Necessidade ?? 0),
          categoria('Lazer', perc.percentagem_lazer, rendimentoTotal, perc.reforco_lazer ?? 0, gastosDoMes.Lazer ?? 0),
          categoria('Poupanca', perc.percentagem_poupanca, rendimentoTotal, perc.reforco_poupanca ?? 0, gastosDoMes.Poupanca ?? 0),
        ]
      : []

    const sobraTransferivel = categorias
      .filter((c) => c.tipo !== 'Poupanca' && c.restante > 0)
      .reduce((soma, c) => soma + c.restante, 0)

    resumos[plano.mes_ano] = {
      mes_ano: plano.mes_ano,
      percentagens: perc,
      rendimentoRegistado,
      rendimentoTransferido,
      rendimentoTotal,
      categorias,
      sobraTransferivel,
    }
    transferir = sobraTransferivel
  }
  return resumos
}

/** O plano mais recente (por mês), ou null. */
export function planoMaisRecente(planos: Plano[]): Plano | null {
  return [...planos].sort((a, b) => indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano))[0] ?? null
}
