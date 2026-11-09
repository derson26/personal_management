/**
 * Regras dos gastos face ao plano (aplicadas no servidor a cada criar/atualizar
 * de um gasto):
 *
 * - o gasto tem de pertencer a um plano **Ativo**, com percentagens definidas;
 * - o gasto só passa se couber no valor disponível da sua categoria
 *   (Necessidade, Lazer ou Poupança) nesse plano: base (rendimentos +
 *   rendimento transferido) + reforço − gastos. Sem valor disponível, o
 *   utilizador tem de reforçar o plano primeiro.
 *
 * O orçamento vem de `calcularPlanos` (o mesmo cálculo que o painel mostra).
 * Como o rendimento transferido depende de todos os planos anteriores, a regra
 * corre depois de gravar, numa transação: se a categoria ficar negativa (e
 * pior do que estava), a escrita é desfeita.
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '../types/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes, type ResumoPlano } from '../utils/plano'
import { ErroRecurso, type ContextoBD, type Linha } from './repositorio'

export const ERRO_SEM_PLANO_ATIVO = 'Só podes registar gastos num plano ativo.'
export const ERRO_SEM_PERCENTAGENS = 'Define primeiro as percentagens do plano.'
export const ERRO_SEM_DISPONIVEL = 'O gasto excede o valor disponível no plano. Faz um reforço do plano.'

/** Orçamento de todos os planos do espaço (o mesmo cálculo do painel). */
export function resumosDoEspaco(ctx: ContextoBD): Record<string, ResumoPlano> {
  const planos = ctx.consultar('SELECT * FROM Plano') as unknown as Plano[]
  const percentagens = ctx.consultar(
    'SELECT * FROM Percentagem_Plano ORDER BY id_percentagem_plano DESC',
  ) as unknown as PercentagensPlano[]
  const rendimentos = ctx.consultar('SELECT mes_ano, valor FROM Rendimento') as unknown as Rendimento[]
  const gastos = ctx.consultar('SELECT mes_ano, tipo_de_gasto, valor FROM Gasto') as unknown as Gasto[]
  const movimentos = ctx.consultar(
    'SELECT id_conta, id_conta_contraparte, data, valor, id_transferencia FROM Movimento WHERE id_transferencia IS NOT NULL',
  ) as unknown as Movimento[]
  const contas = ctx.consultar('SELECT id_conta, tipo_de_conta FROM Conta') as unknown as Conta[]
  return calcularPlanos(planos, percentagens, rendimentos, gastos, transferenciasPoupancaPorMes(movimentos, contas))
}

/** Valor ainda disponível de uma categoria num plano (null se o plano não tem percentagens). */
function disponivel(ctx: ContextoBD, mesAno: string, tipo: string): number | null {
  const resumo = resumosDoEspaco(ctx)[mesAno]
  const categoria = resumo?.categorias.find((c) => c.tipo === tipo)
  return categoria ? categoria.restante : null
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
): T {
  const mesAno = String(corpo.mes_ano ?? atual?.mes_ano ?? '')
  const tipo = String(corpo.tipo_de_gasto ?? atual?.tipo_de_gasto ?? '')

  const plano = ctx.consultar('SELECT estado FROM Plano WHERE mes_ano = ?', [mesAno])[0]
  if (!plano || plano.estado !== 'Ativo') throw new ErroRecurso(ERRO_SEM_PLANO_ATIVO)

  const antes = disponivel(ctx, mesAno, tipo)
  if (antes === null) throw new ErroRecurso(ERRO_SEM_PERCENTAGENS)

  return ctx.transacao(() => {
    const resultado = escrever()
    const depois = disponivel(ctx, mesAno, tipo) ?? 0
    // Só recusa o que piora o orçamento (editar a descrição de um gasto antigo
    // numa categoria já negativa continua a ser possível).
    if (depois < 0 && depois < antes) throw new ErroRecurso(ERRO_SEM_DISPONIVEL)
    return resultado
  })
}
