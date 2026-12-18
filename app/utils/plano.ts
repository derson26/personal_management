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
 * Rendimentos «Por Categoria» (com `categoria`): não são repartidos; entram
 * inteiros como reforço da categoria escolhida (e não em `rendimentoRegistado`).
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
  /** «MM-AAAA|SIGLA» */
  id_plano: string
  mes_ano: string
  sigla_da_moeda: string
  percentagens: PercentagensPlano | null
  /** Rendimentos registados repartidos pelas percentagens (sem os «Por Categoria»). */
  rendimentoRegistado: number
  /** Rendimentos «Por Categoria»: somados ao reforço da categoria escolhida. */
  rendimentoPorCategoria: Record<TipoCategoria, number>
  /** Sobra de Necessidade + Lazer do plano anterior. */
  rendimentoTransferido: number
  rendimentoTotal: number
  /** Vazio quando o plano ainda não tem percentagens. */
  categorias: ResumoCategoria[]
  /** O que este plano passa ao plano seguinte (sobras positivas de Necessidade e Lazer). */
  sobraTransferivel: number
}

/** Chave de um plano: «MM-AAAA|SIGLA» (um plano por mês e por moeda). */
export function chavePlano(mesAno: string, sigla: string): string {
  return `${mesAno}|${sigla}`
}

/**
 * Últimas percentagens registadas por plano («MM-AAAA|SIGLA»): a primeira linha
 * de cada plano na lista.
 */
export function percentagensPorPlano(percentagens: PercentagensPlano[]): Record<string, PercentagensPlano> {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of percentagens) {
    const chave = chavePlano(linha.mes_ano, linha.sigla_da_moeda)
    if (!mapa[chave]) mapa[chave] = linha
  }
  return mapa
}

function somarPorPlano<T extends { mes_ano: string; sigla_da_moeda: string; valor: number }>(
  linhas: T[],
): Record<string, number> {
  const mapa: Record<string, number> = {}
  for (const l of linhas) {
    const chave = chavePlano(l.mes_ano, l.sigla_da_moeda)
    mapa[chave] = (mapa[chave] ?? 0) + l.valor
  }
  return mapa
}

/** Transferências entre a conta à Ordem e as contas Poupança de um mês. */
export type TransferenciasPoupanca = { transferido: number; reforco: number }

/**
 * Soma, por plano («MM-AAAA|SIGLA»: o plano gravado na transferência — `mes_plano`,
 * o Ativo quando foi registada — ou, nas antigas, o mês da data; e a moeda da conta), o que foi
 * transferido da Ordem para Poupança (`transferido`) e da Poupança para a Ordem
 * (`reforco`). Usa a perna de crédito de cada transferência (valor > 0) e o tipo
 * da conta contraparte.
 */
export function transferenciasPoupancaPorMes(
  movimentos: (Pick<Movimento, 'id_conta' | 'id_conta_contraparte' | 'data' | 'valor' | 'id_transferencia'> &
    Partial<Pick<Movimento, 'mes_plano'>>)[],
  contas: Pick<Conta, 'id_conta' | 'tipo_de_conta' | 'sigla_da_moeda'>[],
): Record<string, TransferenciasPoupanca> {
  const tipo = new Map(contas.map((c) => [c.id_conta, c.tipo_de_conta]))
  const sigla = new Map(contas.map((c) => [c.id_conta, c.sigla_da_moeda]))
  const mapa: Record<string, TransferenciasPoupanca> = {}
  for (const m of movimentos) {
    if (!m.id_transferencia || !m.id_conta_contraparte || m.valor <= 0 || !m.data) continue
    const destino = tipo.get(m.id_conta)
    const origem = tipo.get(m.id_conta_contraparte)
    const mes = m.mes_plano || `${m.data.slice(5, 7)}-${m.data.slice(0, 4)}`
    const mesAno = chavePlano(mes, sigla.get(m.id_conta) ?? '')
    if (origem === 'Ordem' && destino === 'Poupança') {
      ;(mapa[mesAno] ??= { transferido: 0, reforco: 0 }).transferido += m.valor
    } else if (origem === 'Poupança' && destino === 'Ordem') {
      ;(mapa[mesAno] ??= { transferido: 0, reforco: 0 }).reforco += m.valor
    }
  }
  return mapa
}

/**
 * Reparte `total` (cêntimos) pelas `percentagens` (0–1) sem perder nem criar
 * cêntimos: cada parte fica com o valor arredondado para baixo e os cêntimos que
 * faltam vão para as partes com maior resto (método do maior resto; em empate,
 * a primeira). Com percentagens que somam 100 %, a soma das partes é sempre
 * igual ao total. Ex.: 4331,15 € a 65/5/30 % dá 2815,25 + 216,56 + 1299,34.
 */
export function distribuirPorPercentagens(total: number, percentagens: number[]): number[] {
  // Arredonda o produto a 1e-6 cêntimo para tirar o ruído da vírgula flutuante
  // (433115 × 0,65 = 281524,74999… em vez de 281524,75).
  const exatos = percentagens.map((p) => Math.round(total * p * 1e6) / 1e6)
  const partes = exatos.map((e) => Math.floor(e))
  const alvo = Math.round(exatos.reduce((s, e) => s + e, 0))
  let faltam = alvo - partes.reduce((s, v) => s + v, 0)
  const ordem = exatos
    .map((e, i) => ({ i, resto: e - Math.floor(e) }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (let k = 0; faltam > 0 && ordem.length > 0; k = (k + 1) % ordem.length, faltam--) {
    partes[ordem[k]!.i]! += 1
  }
  return partes
}

function categoria(
  tipo: TipoCategoria,
  percentagem: number,
  base: number,
  reforco: number,
  gasto: number,
  transferido = 0,
): ResumoCategoria {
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
 * Resumo de todos os planos, por `id_plano` («MM-AAAA|SIGLA»). Em cada moeda,
 * os planos são percorridos por ordem cronológica: cada um recebe a sobra
 * (Necessidade + Lazer) do plano anterior da mesma moeda. Um plano sem
 * percentagens não distribui nada e não passa nada ao seguinte.
 */
export function calcularPlanos(
  planos: Plano[],
  percentagens: PercentagensPlano[],
  rendimentos: Rendimento[],
  gastos: Gasto[],
  transferencias: Record<string, TransferenciasPoupanca> = {},
): Record<string, ResumoPlano> {
  const porPlano = percentagensPorPlano(percentagens)
  const rendimentoPorPlano = somarPorPlano(rendimentos.filter((r) => !r.categoria))
  const rendimentoCategoriaPorPlano: Record<string, Record<TipoCategoria, number>> = {}
  for (const r of rendimentos) {
    if (!r.categoria) continue
    const porCategoria = (rendimentoCategoriaPorPlano[chavePlano(r.mes_ano, r.sigla_da_moeda)] ??= {
      Necessidade: 0,
      Lazer: 0,
      Poupanca: 0,
    })
    porCategoria[r.categoria] += r.valor
  }
  const gastoPorPlanoTipo: Record<string, Record<string, number>> = {}
  for (const g of gastos) {
    const porTipo = (gastoPorPlanoTipo[chavePlano(g.mes_ano, g.sigla_da_moeda)] ??= {})
    porTipo[g.tipo_de_gasto] = (porTipo[g.tipo_de_gasto] ?? 0) + g.valor
  }

  const cronologicos = [...planos].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
  const resumos: Record<string, ResumoPlano> = {}
  // A sobra passa para o plano seguinte da mesma moeda.
  const transferirPorMoeda: Record<string, number> = {}

  for (const plano of cronologicos) {
    const chave = chavePlano(plano.mes_ano, plano.sigla_da_moeda)
    const perc = porPlano[chave] ?? null
    const rendimentoRegistado = rendimentoPorPlano[chave] ?? 0
    const rendimentoTransferido = transferirPorMoeda[plano.sigla_da_moeda] ?? 0
    const rendimentoTotal = rendimentoRegistado + rendimentoTransferido
    const gastosDoMes = gastoPorPlanoTipo[chave] ?? {}
    const rendimentoPorCategoria = rendimentoCategoriaPorPlano[chave] ?? { Necessidade: 0, Lazer: 0, Poupanca: 0 }

    const bases = perc
      ? distribuirPorPercentagens(rendimentoTotal, [
          perc.percentagem_necessidade,
          perc.percentagem_lazer,
          perc.percentagem_poupanca,
        ])
      : []
    const categorias = perc
      ? [
          categoria(
            'Necessidade',
            perc.percentagem_necessidade,
            bases[0]!,
            (perc.reforco_necessidade ?? 0) + rendimentoPorCategoria.Necessidade,
            gastosDoMes.Necessidade ?? 0,
          ),
          categoria(
            'Lazer',
            perc.percentagem_lazer,
            bases[1]!,
            (perc.reforco_lazer ?? 0) + rendimentoPorCategoria.Lazer,
            gastosDoMes.Lazer ?? 0,
          ),
          categoria(
            'Poupanca',
            perc.percentagem_poupanca,
            bases[2]!,
            (perc.reforco_poupanca ?? 0) + (transferencias[chave]?.reforco ?? 0) + rendimentoPorCategoria.Poupanca,
            gastosDoMes.Poupanca ?? 0,
            transferencias[chave]?.transferido ?? 0,
          ),
        ]
      : []

    const sobraTransferivel = categorias
      .filter((c) => c.tipo !== 'Poupanca' && c.restante > 0)
      .reduce((soma, c) => soma + c.restante, 0)

    resumos[chave] = {
      id_plano: chave,
      mes_ano: plano.mes_ano,
      sigla_da_moeda: plano.sigla_da_moeda,
      percentagens: perc,
      rendimentoRegistado,
      rendimentoPorCategoria,
      rendimentoTransferido,
      rendimentoTotal,
      categorias,
      sobraTransferivel,
    }
    transferirPorMoeda[plano.sigla_da_moeda] = sobraTransferivel
  }
  return resumos
}

/** O plano mais recente (por mês), ou null. Com `sigla`, só os dessa moeda. */
export function planoMaisRecente(planos: Plano[], sigla?: string): Plano | null {
  const lista = sigla ? planos.filter((p) => p.sigla_da_moeda === sigla) : planos
  return [...lista].sort((a, b) => indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano))[0] ?? null
}
