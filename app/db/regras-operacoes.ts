/**
 * O plano controla as operações financeiras (aplicado no servidor):
 *
 * - rendimentos (criar/atualizar): o `mes_ano` tem de ser o do plano **Ativo**;
 * - movimentos do extrato (criar/atualizar: depósitos, acertos, ...) e
 *   transferências: a data tem de cair no mês do plano **Ativo**.
 *
 * Os gastos têm a sua própria regra (`regras-gastos.ts`). Criar contas e
 * planos, investir, resgatar e registar ações continuam livres.
 */
import { ErroRecurso, type ContextoBD, type Linha } from './repositorio'

export const ERRO_RENDIMENTO_SEM_PLANO = 'Só podes registar rendimentos no plano ativo.'
export const ERRO_OPERACAO_SEM_PLANO =
  'Só podes registar movimentos e transferências no mês do plano ativo. Cria o plano primeiro.'

/** `AAAA-MM-DD` → `MM-AAAA`. */
export function mesAnoDaData(data: string): string {
  return `${data.slice(5, 7)}-${data.slice(0, 4)}`
}

function ehPlanoAtivo(ctx: ContextoBD, mesAno: string): boolean {
  const plano = ctx.consultar('SELECT estado FROM Plano WHERE mes_ano = ?', [mesAno])[0]
  return plano?.estado === 'Ativo'
}

/** Rendimentos: só no plano Ativo. `atual` é o rendimento antes de atualizar. */
export function exigirPlanoAtivoRendimento(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null) {
  const mesAno = String(corpo.mes_ano ?? atual?.mes_ano ?? '')
  if (!ehPlanoAtivo(ctx, mesAno)) throw new ErroRecurso(ERRO_RENDIMENTO_SEM_PLANO)
}

/** Movimentos e transferências: a data tem de cair no mês do plano Ativo. */
export function exigirPlanoAtivoData(ctx: ContextoBD, data: unknown) {
  const texto = typeof data === 'string' ? data : ''
  if (texto.length < 10 || !ehPlanoAtivo(ctx, mesAnoDaData(texto))) throw new ErroRecurso(ERRO_OPERACAO_SEM_PLANO)
}
