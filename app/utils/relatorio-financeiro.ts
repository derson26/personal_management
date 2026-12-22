/**
 * Relatório financeiro do plano (Painel › Analisar › Relatório): a performance
 * financeira do plano escolhido num só documento — rendimentos, orçamento e
 * gastos por categoria, a evolução dos últimos planos, as contas e o desafio.
 *
 * Só números (cêntimos) e nomes: o ecrã (`RelatorioFinanceiro.vue`) e o PDF
 * (`app/utils/pdf-relatorio-financeiro.ts`) formatam e desenham os gráficos a
 * partir daqui, por isso mostram sempre o mesmo.
 */
import type { Conta, Desafio, Gasto, Plano } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { indiceMesAno } from '~/utils/formato'
import { anoEmCurso, progressoAno, simularJurosCompostos } from '~/utils/juros'
import { CORES_CATEGORIA_GASTO, nomeDaCategoriaGasto, totaisPorCategoria } from '~/utils/painel-gastos'
import { resumoCategorias, valorTotalDaConta } from '~/utils/painel-contas'
import type { ResumoCategoria, ResumoPlano, TipoCategoria } from '~/utils/plano'
import { agruparValorBase } from '~/utils/valor-base'

/** Quantos planos (da mesma moeda, até ao escolhido) entram na evolução. */
export const PLANOS_NA_EVOLUCAO = 6

/** Cores das séries dos gráficos (entradas e gastos). */
export const COR_ENTRADAS = '#2663c7'
export const COR_GASTOS = '#d9480f'
/** Cor do orçado (barras orçado × gasto). */
export const COR_ORCADO = '#94a3b8'

/** Grupo do gráfico de barras do ecrã (`GraficoBarras.vue`). */
export type GrupoGraficoBarras = {
  chave: string
  rotulo: string
  destaque?: boolean
  barras: { valor: number; cor: string; texto: string }[]
}

export type CategoriaRelatorio = {
  tipo: TipoCategoria
  nome: string
  cor: string
  /** Percentagem do plano (0–1). */
  percentagem: number
  /** Parte do total de rendimento desta categoria (a Poupança sem as transferências para a Ordem). */
  orcado: number
  gasto: number
  /** Orçado − gasto (pode ser negativo); a soma das categorias dá o saldo. */
  disponivel: number
  /** Gasto em % do orçado (0–100+; 0 sem orçado). */
  usado: number
}

export type FatiaRelatorio = { chave: string; nome: string; cor: string; valor: number; n: number }

export type PlanoEvolucao = { mes_ano: string; entradas: number; gastos: number; atual: boolean }

export type DesafioRelatorio = {
  percentagem: number
  anos: number
  dataInicio: string | null
  valorInicial: number
  valorAtual: number
  /** Objetivo no fim do desafio (acumulado do último ano). */
  objetivoFinal: number
  /** Progresso total, do valor inicial ao objetivo final (0–1). */
  progressoTotal: number
  /** Ano em curso (1..n), o seu objetivo, o progresso nele e o que falta. */
  ano: number
  objetivoAno: number
  progressoAno: number
  faltaAno: number
  /** Anos já conseguidos (valor atual ≥ acumulado do ano). */
  anosConseguidos: number
}

export type DadosRelatorioFinanceiro = {
  mes_ano: string
  sigla: string
  moeda: string
  estado: string
  /** Rendimentos registados, incluindo os «Por Categoria». */
  registado: number
  /** Sobra do plano anterior. */
  transferido: number
  /** Reforços de Necessidade e Lazer. */
  reforcos: number
  /** Total de rendimento, como em Painel › Rendimento: registado + transferido + reforços (= soma do orçado). */
  entradas: number
  gastos: number
  nGastos: number
  /** Entradas − gastos. */
  saldo: number
  /** Gastos em % das entradas (0–100+). */
  usado: number
  categorias: CategoriaRelatorio[]
  /** Gastos do plano por categoria (gráfico circular). */
  gastosPorCategoria: FatiaRelatorio[]
  /** Últimos planos da moeda (o escolhido por último). */
  evolucao: PlanoEvolucao[]
  /** Contas da moeda por tipo (só os tipos com contas). */
  contasPorTipo: FatiaRelatorio[]
  patrimonio: number
  nContas: number
  /** Poupança + investimento (a base do desafio). */
  poupancaInvestida: number
  desafio: DesafioRelatorio | null
}

const ORDEM: TipoCategoria[] = ['Necessidade', 'Lazer', 'Poupanca']

/** Percentagem inteira (0–100+) de `parte` em `total`; 0 sem total. */
export function percentagemDe(parte: number, total: number): number {
  return total > 0 ? (parte / total) * 100 : 0
}

const somaPorCategoria = (resumo: ResumoPlano): number =>
  Object.values(resumo.rendimentoPorCategoria).reduce((s, v) => s + v, 0)

/**
 * Orçado da categoria só com rendimento. Na Poupança o reforço de `calcularPlanos`
 * inclui as transferências Poupança → Ordem, que só mudam dinheiro de conta: aqui
 * contam apenas a sua parte do rendimento e os rendimentos «Por Categoria».
 */
function orcadoDe(resumo: ResumoPlano, c: ResumoCategoria): number {
  return c.tipo === 'Poupanca' ? c.base + resumo.rendimentoPorCategoria.Poupanca : c.orcado
}

/** Total de rendimento do plano (o mesmo de Painel › Rendimento): a soma do orçado, ou só o rendimento sem percentagens. */
function entradasDe(resumo: ResumoPlano | undefined): number {
  if (!resumo) return 0
  if (resumo.categorias.length) return resumo.categorias.reduce((s, c) => s + orcadoDe(resumo, c), 0)
  return resumo.rendimentoTotal + somaPorCategoria(resumo)
}

/** Dados do desafio da moeda, com as taxas do desafio em todos os anos. */
export function dadosDesafio(desafio: Desafio | null | undefined, valorAtual: number): DesafioRelatorio | null {
  if (!desafio) return null
  const anos = Math.max(1, Math.round((desafio.duracao || 12) / 12))
  const taxas = Array.from({ length: anos }, () => desafio.percentagem)
  const linhas = simularJurosCompostos(desafio.valor_base, taxas, desafio.percentagem)
  const emCurso = anoEmCurso(linhas, desafio.valor_base, valorAtual)
  const objetivoFinal = linhas.at(-1)?.acumulado ?? desafio.valor_base
  const linhaAno = emCurso ? linhas[emCurso.indice] : undefined
  const objetivoAno = linhaAno?.acumulado ?? objetivoFinal
  const anosConseguidos = linhas.filter((l) => valorAtual >= l.acumulado).length
  return {
    percentagem: desafio.percentagem,
    anos,
    dataInicio: desafio.data_inicio || desafio.criado_em?.slice(0, 10) || null,
    valorInicial: desafio.valor_base,
    valorAtual,
    objetivoFinal,
    progressoTotal: progressoAno(desafio.valor_base, objetivoFinal, valorAtual),
    ano: (emCurso?.indice ?? 0) + 1,
    objetivoAno,
    progressoAno: emCurso ? progressoAno(emCurso.inicio, objetivoAno, valorAtual) : 0,
    faltaAno: Math.max(0, objetivoAno - valorAtual),
    anosConseguidos,
  }
}

export type EntradaRelatorio = {
  plano: Plano
  /** Resumos de todos os planos (`calcularPlanos`), por «MM-AAAA|SIGLA». */
  resumos: Record<string, ResumoPlano>
  planos: Plano[]
  gastos: Gasto[]
  contas: Conta[]
  desafios: Desafio[]
}

export function dadosRelatorioFinanceiro(e: EntradaRelatorio): DadosRelatorioFinanceiro {
  const { plano } = e
  const sigla = plano.sigla_da_moeda
  const resumo = e.resumos[plano.id_plano]

  const categorias: CategoriaRelatorio[] = [...(resumo?.categorias ?? [])]
    .sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo))
    .map((c) => {
      const orcado = orcadoDe(resumo!, c)
      return {
        tipo: c.tipo,
        nome: nomeDaCategoriaGasto(c.tipo),
        cor: CORES_CATEGORIA_GASTO[c.tipo],
        percentagem: c.percentagem,
        orcado,
        gasto: c.gasto,
        disponivel: orcado - c.gasto,
        usado: percentagemDe(c.gasto, orcado),
      }
    })

  const gastosDoPlano = e.gastos.filter((g) => g.mes_ano === plano.mes_ano && g.sigla_da_moeda === sigla)
  const totalGastos = gastosDoPlano.reduce((s, g) => s + g.valor, 0)
  const entradas = entradasDe(resumo)
  const registado = resumo ? resumo.rendimentoRegistado + somaPorCategoria(resumo) : 0
  const transferido = resumo?.rendimentoTransferido ?? 0

  const porCategoria = totaisPorCategoria(gastosDoPlano)
  const gastosPorCategoria: FatiaRelatorio[] = [...porCategoria.linhas]
    .sort((a, b) => ORDEM.indexOf(a.chave as TipoCategoria) - ORDEM.indexOf(b.chave as TipoCategoria))
    .map((l) => ({ chave: l.chave, nome: l.nome, cor: l.cor ?? '#64748b', valor: l.valor, n: l.n }))

  // Evolução: os últimos planos desta moeda até ao escolhido.
  const indice = indiceMesAno(plano.mes_ano)
  const evolucao: PlanoEvolucao[] = e.planos
    .filter((p) => p.sigla_da_moeda === sigla && indiceMesAno(p.mes_ano) <= indice)
    .sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
    .slice(-PLANOS_NA_EVOLUCAO)
    .map((p) => ({
      mes_ano: p.mes_ano,
      entradas: entradasDe(e.resumos[p.id_plano]),
      gastos: e.gastos.filter((g) => g.mes_ano === p.mes_ano && g.sigla_da_moeda === sigla).reduce((s, g) => s + g.valor, 0),
      atual: p.id_plano === plano.id_plano,
    }))

  const contasDaMoeda = e.contas.filter((c) => c.sigla_da_moeda === sigla)
  const contasPorTipo: FatiaRelatorio[] = resumoCategorias(contasDaMoeda)
    .linhas.filter((l) => l.contas > 0)
    .map((l) => ({ chave: l.tipo, nome: l.nome, cor: l.cor, valor: l.valor, n: l.contas }))
  const patrimonio = contasDaMoeda.reduce((s, c) => s + valorTotalDaConta(c), 0)
  const poupancaInvestida = agruparValorBase(contasDaMoeda).find((g) => g.sigla_da_moeda === sigla)?.valor_base ?? 0

  const desafio = e.desafios.find((d) => d.sigla_da_moeda === sigla)

  return {
    mes_ano: plano.mes_ano,
    sigla,
    moeda: plano.moeda,
    estado: plano.estado,
    registado,
    transferido,
    reforcos: Math.max(0, entradas - registado - transferido),
    entradas,
    gastos: totalGastos,
    nGastos: gastosDoPlano.length,
    saldo: entradas - totalGastos,
    usado: percentagemDe(totalGastos, entradas),
    categorias,
    gastosPorCategoria,
    evolucao,
    contasPorTipo,
    patrimonio,
    nContas: contasDaMoeda.length,
    poupancaInvestida,
    desafio: dadosDesafio(desafio, poupancaInvestida),
  }
}

/** «73%» (inteiro; uma casa decimal abaixo de 10%). */
export function textoPercentagem(valor: number): string {
  const v = Number.isFinite(valor) ? valor : 0
  const casas = v > 0 && v < 10 ? 1 : 0
  return `${v.toFixed(casas).replace('.', ',')}%`
}

/** Frase-resumo do plano (topo do relatório). */
export function resumoTexto(d: DadosRelatorioFinanceiro, fmt: (v: number) => string): string {
  if (!d.entradas && !d.gastos) return t('relatorio.resumoSemDados')
  return t(d.saldo >= 0 ? 'relatorio.resumoPositivo' : 'relatorio.resumoNegativo', {
    usado: textoPercentagem(d.usado),
    entradas: fmt(d.entradas),
    saldo: fmt(Math.abs(d.saldo)),
  })
}
