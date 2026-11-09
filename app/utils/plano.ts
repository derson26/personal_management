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
 *
 * Poupança e transferências (pelo mês da data da transferência):
 * - Ordem → Poupança: entra em «Transferido» e baixa o que falta poupar; o
 *   total nunca fica negativo por causa disto (fica a 0);
 * - Poupança → Ordem: entra como reforço da Poupança.
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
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
  /**
   * Só na Poupança: valor transferido da conta à Ordem para contas Poupança,
   * limitado ao que o plano tem para poupar (nunca mais do que orçado − gasto).
   */
  transferido: number
  /** base + reforço */
  orcado: number
  /** orçado − gasto − transferido (pode ser negativo pelos gastos, nunca pelo transferido) */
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

/** Transferências entre a conta à Ordem e as contas Poupança de um mês. */
export type TransferenciasPoupanca = { transferido: number; reforco: number }

/**
 * Soma, por `mes_ano` (mês da data), o que foi transferido da Ordem para
 * Poupança (`transferido`) e da Poupança para a Ordem (`reforco`). Usa a perna
 * de crédito de cada transferência (valor > 0) e o tipo da conta contraparte.
 */
export function transferenciasPoupancaPorMes(
  movimentos: Pick<Movimento, 'id_conta' | 'id_conta_contraparte' | 'data' | 'valor' | 'id_transferencia'>[],
  contas: Pick<Conta, 'id_conta' | 'tipo_de_conta'>[],
): Record<string, TransferenciasPoupanca> {
  const tipo = new Map(contas.map((c) => [c.id_conta, c.tipo_de_conta]))
  const mapa: Record<string, TransferenciasPoupanca> = {}
  for (const m of movimentos) {
    if (!m.id_transferencia || !m.id_conta_contraparte || m.valor <= 0 || !m.data) continue
    const destino = tipo.get(m.id_conta)
    const origem = tipo.get(m.id_conta_contraparte)
    const mesAno = `${m.data.slice(5, 7)}-${m.data.slice(0, 4)}`
    if (origem === 'Ordem' && destino === 'Poupança') {
      ;(mapa[mesAno] ??= { transferido: 0, reforco: 0 }).transferido += m.valor
    } else if (origem === 'Poupança' && destino === 'Ordem') {
      ;(mapa[mesAno] ??= { transferido: 0, reforco: 0 }).reforco += m.valor
    }
  }
  return mapa
}

function categoria(
  tipo: TipoCategoria,
  percentagem: number,
  rendimentoTotal: number,
  reforco: number,
  gasto: number,
  transferido = 0,
): ResumoCategoria {
  const base = Math.round(percentagem * rendimentoTotal)
  const orcado = base + reforco
  const antes = orcado - gasto
  // Conta no máximo o que o plano tem para poupar: o resto é capital extra que o
  // utilizador já tinha na Ordem. Assim o total da Poupança nunca fica negativo.
  const transferidoNoPlano = Math.min(transferido, Math.max(0, antes))
  const restante = antes - transferidoNoPlano
  return {
    tipo,
    percentagem,
    base,
    reforco,
    gasto,
    transferido: transferidoNoPlano,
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
  transferencias: Record<string, TransferenciasPoupanca> = {},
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
          categoria(
            'Poupanca',
            perc.percentagem_poupanca,
            rendimentoTotal,
            (perc.reforco_poupanca ?? 0) + (transferencias[plano.mes_ano]?.reforco ?? 0),
            gastosDoMes.Poupanca ?? 0,
            transferencias[plano.mes_ano]?.transferido ?? 0,
          ),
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
