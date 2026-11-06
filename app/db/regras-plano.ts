/**
 * Regras dos reforços do plano (aplicadas no servidor a cada atualizar de
 * `percentagens-plano`): os reforços de Necessidade e Lazer acumulam e **só
 * podem aumentar**. Baixar um reforço depois de haver gastos feitos com ele
 * podia deixar a categoria com um total negativo.
 *
 * A Poupança não é reforçada (o ecrã guarda sempre 0), por isso fica de fora.
 */
import { ErroRecurso, type ContextoBD } from './repositorio'

export const ERRO_REFORCO_REDUZIR = 'O reforço só pode aumentar: não é possível reduzir um reforço já feito.'

const CAMPOS = ['reforco_necessidade', 'reforco_lazer'] as const

export function verificarReforcos(ctx: ContextoBD, chave: unknown, corpo: Record<string, unknown>): void {
  if (!CAMPOS.some((campo) => campo in corpo)) return
  const atual = ctx.consultar(
    'SELECT reforco_necessidade, reforco_lazer FROM Percentagem_Plano WHERE id_percentagem_plano = ?',
    [chave],
  )[0]
  if (!atual) return // o repositório responde "Registo não encontrado"
  for (const campo of CAMPOS) {
    if (!(campo in corpo)) continue
    if (Number(corpo[campo]) < Number(atual[campo] ?? 0)) throw new ErroRecurso(ERRO_REFORCO_REDUZIR)
  }
}
