/**
 * Regras dos gastos face ao plano (aplicadas no servidor a cada criar/atualizar
 * de um gasto):
 *
 * - o gasto tem de pertencer a um plano **Ativo**, com percentagens definidas: o
 *   plano do seu mês na moeda da conta (há um plano por mês e por moeda);
 * - o gasto só passa se couber no valor disponível da sua categoria
 *   (Necessidade, Lazer ou Poupança) nesse plano: base (rendimentos +
 *   rendimento transferido) + reforço − gastos. Sem valor disponível, o
 *   utilizador tem de reforçar o plano primeiro.
 *
 * **Reforço adicional**: se o gasto exceder o disponível de Necessidade ou Lazer
 * e o utilizador o aceitar no formulário, a operação traz `reforcoAdicional`
 * (o máximo, em cêntimos, que o utilizador aceitou). Depois de gravar o gasto,
 * a falta (até esse máximo) é somada ao reforço da categoria, com histórico, na
 * mesma transação; se faltar mais do que foi aceite, nada é gravado. O reforço
 * precisa de fundo de maneio (como em /planos/reforcar): saldo das contas à Ordem
 * e carteiras físicas na moeda do plano − reforços que o plano já tem.
 *
 * **Contas Refeição**: os cartões de refeição são só para alimentação, por isso
 * um gasto numa conta Refeição só é aceite com o subtipo «Alimentação».
 *
 * **Estado**: um gasto «Pendente» já conta para o plano (o valor fica reservado na
 * categoria), só não debita a conta. Mudar só o estado (e a data) não mexe no
 * orçamento, por isso é aceite mesmo que o plano já não seja o Ativo.
 *
 * O orçamento vem de `calcularPlanos` (o mesmo cálculo que o painel mostra).
 * Como o rendimento transferido depende de todos os planos anteriores, a regra
 * corre depois de gravar, numa transação: se a categoria ficar negativa (e
 * pior do que estava), a escrita é desfeita.
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '../types/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes, type ResumoPlano } from '../utils/plano'
import { SUBTIPO_GASTO_REFEICAO } from '../utils/dominio'
import { ErroRecurso, type ContextoBD, type Linha } from './repositorio'
import { reforcarCategoria } from './regras-plano'

export const ERRO_SEM_PLANO_ATIVO = 'Só podes registar gastos num plano ativo.'
export const ERRO_SEM_PERCENTAGENS = 'Define primeiro as percentagens do plano.'
export const ERRO_SEM_DISPONIVEL = 'O gasto excede o valor disponível no plano. Faz um reforço do plano.'
export const ERRO_SEM_FUNDOS_REFORCO = 'Não tens fundos suficientes para o reforço adicional deste gasto.'
export const ERRO_REFORCO_CATEGORIA = 'Só se reforçam as categorias Necessidade e Lazer.'
export const ERRO_MOEDA_CONTA = 'A moeda tem de ser a da conta escolhida.'
export const ERRO_ESTADO_GASTO = 'O estado do gasto tem de ser Pendente ou Efetuado.'
export const ERRO_REFEICAO_ALIMENTACAO = 'As contas Refeição só aceitam gastos do subtipo Alimentação.'

/** Orçamento de todos os planos do espaço (o mesmo cálculo do painel). */
export function resumosDoEspaco(ctx: ContextoBD): Record<string, ResumoPlano> {
  const planos = ctx.consultar('SELECT * FROM Plano') as unknown as Plano[]
  const percentagens = ctx.consultar(
    'SELECT * FROM Percentagem_Plano ORDER BY id_percentagem_plano DESC',
  ) as unknown as PercentagensPlano[]
  const rendimentos = ctx.consultar('SELECT mes_ano, sigla_da_moeda, valor, categoria FROM Rendimento') as unknown as Rendimento[]
  const gastos = ctx.consultar('SELECT mes_ano, sigla_da_moeda, tipo_de_gasto, valor FROM Gasto') as unknown as Gasto[]
  const movimentos = ctx.consultar(
    'SELECT id_conta, id_conta_contraparte, data, valor, id_transferencia FROM Movimento WHERE id_transferencia IS NOT NULL',
  ) as unknown as Movimento[]
  const contas = ctx.consultar('SELECT id_conta, tipo_de_conta, sigla_da_moeda FROM Conta') as unknown as Conta[]
  return calcularPlanos(planos, percentagens, rendimentos, gastos, transferenciasPoupancaPorMes(movimentos, contas))
}

/** Moeda (sigla) de uma conta ('' se não existir). */
export function siglaDaConta(ctx: ContextoBD, idConta: unknown): string {
  const conta = ctx.consultar('SELECT sigla_da_moeda FROM Conta WHERE id_conta = ?', [Number(idConta)])[0]
  return conta ? String(conta.sigla_da_moeda) : ''
}

/** Fundo de maneio para reforços: saldo das contas à Ordem/carteiras − reforços do plano. */
function fundosParaReforco(ctx: ContextoBD, mesAno: string, sigla: string): number {
  const saldo = Number(
    ctx.consultar(
      `SELECT COALESCE(SUM(valor), 0) AS s FROM Conta
        WHERE tipo_de_conta IN ('Ordem', 'Carteira') AND sigla_da_moeda = ?`,
      [sigla],
    )[0]?.s ?? 0,
  )
  const perc = ctx.consultar(
    `SELECT reforco_necessidade, reforco_lazer FROM Percentagem_Plano
      WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY id_percentagem_plano DESC LIMIT 1`,
    [mesAno, sigla],
  )[0]
  return saldo - Number(perc?.reforco_necessidade ?? 0) - Number(perc?.reforco_lazer ?? 0)
}

/** Valor ainda disponível de uma categoria num plano (null se o plano não tem percentagens). */
function disponivel(ctx: ContextoBD, mesAno: string, sigla: string, tipo: string): number | null {
  const resumo = resumosDoEspaco(ctx)[`${mesAno}|${sigla}`]
  const categoria = resumo?.categorias.find((c) => c.tipo === tipo)
  return categoria ? categoria.restante : null
}

/** A alteração só muda o estado (e/ou a data): os outros campos ficam iguais? */
function soMudaEstado(corpo: Record<string, unknown>, atual: Linha): boolean {
  return (
    corpo.estado !== undefined &&
    corpo.estado !== atual.estado &&
    Object.entries(corpo).every(([campo, valor]) => campo === 'estado' || campo === 'data' || valor === atual[campo])
  )
}

/**
 * Executa a escrita de um gasto (`escrever`) e aplica as regras do plano.
 * `atual` é o gasto antes da alteração (só ao atualizar).
 */
export function comRegrasDeGasto<T>(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
  atual: Linha | null,
  escrever: () => T,
  reforco: { valor?: unknown; autor?: string } = {},
): T {
  if (corpo.estado !== undefined && corpo.estado !== 'Pendente' && corpo.estado !== 'Efetuado') {
    throw new ErroRecurso(ERRO_ESTADO_GASTO)
  }
  if (atual && soMudaEstado(corpo, atual)) return escrever()

  const reforcoMax = Math.max(0, Math.round(Number(reforco.valor) || 0))
  const mesAno = String(corpo.mes_ano ?? atual?.mes_ano ?? '')
  const tipo = String(corpo.tipo_de_gasto ?? atual?.tipo_de_gasto ?? '')
  // O plano é o do mês na moeda da conta (um plano por mês e por moeda).
  const sigla = siglaDaConta(ctx, corpo.id_conta ?? atual?.id_conta)
  const siglaGasto = corpo.sigla_da_moeda ?? atual?.sigla_da_moeda
  if (sigla && siglaGasto !== undefined && siglaGasto !== sigla) throw new ErroRecurso(ERRO_MOEDA_CONTA)

  // Os cartões das contas Refeição são só para alimentação.
  const conta = ctx.consultar('SELECT tipo_de_conta FROM Conta WHERE id_conta = ?', [
    Number(corpo.id_conta ?? atual?.id_conta),
  ])[0]
  const subtipo = corpo.subtipo ?? atual?.subtipo
  if (conta?.tipo_de_conta === 'Refeição' && subtipo !== SUBTIPO_GASTO_REFEICAO) {
    throw new ErroRecurso(ERRO_REFEICAO_ALIMENTACAO)
  }

  const plano = ctx.consultar('SELECT estado FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  if (!plano || plano.estado !== 'Ativo') throw new ErroRecurso(ERRO_SEM_PLANO_ATIVO)

  const antes = disponivel(ctx, mesAno, sigla, tipo)
  if (antes === null) throw new ErroRecurso(ERRO_SEM_PERCENTAGENS)

  // Fundos medidos antes do gasto (o mesmo que o formulário mostra).
  const fundos = reforcoMax > 0 ? fundosParaReforco(ctx, mesAno, sigla) : 0

  return ctx.transacao(() => {
    const resultado = escrever()
    let depois = disponivel(ctx, mesAno, sigla, tipo) ?? 0
    // Reforço adicional aceite pelo utilizador: cobre só a falta, até ao máximo aceite.
    if (depois < 0 && depois < antes && reforcoMax > 0 && -depois <= reforcoMax) {
      if (tipo !== 'Necessidade' && tipo !== 'Lazer') throw new ErroRecurso(ERRO_REFORCO_CATEGORIA)
      if (-depois > fundos) throw new ErroRecurso(ERRO_SEM_FUNDOS_REFORCO)
      reforcarCategoria(ctx, mesAno, sigla, tipo, -depois, reforco.autor ?? '')
      depois = disponivel(ctx, mesAno, sigla, tipo) ?? 0
    }
    // Só recusa o que piora o orçamento (editar a descrição de um gasto antigo
    // numa categoria já negativa continua a ser possível).
    if (depois < 0 && depois < antes) throw new ErroRecurso(ERRO_SEM_DISPONIVEL)
    return resultado
  })
}
