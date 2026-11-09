/**
 * O plano controla as operações financeiras (aplicado no servidor):
 *
 * - rendimentos (criar/atualizar): o `mes_ano` tem de ser o do plano **Ativo**;
 * - movimentos do extrato (criar/atualizar) e transferências: a data tem de
 *   cair no mês do plano **Ativo**.
 *
 * Não precisam de plano: depósitos (e o acerto do mesmo formulário) e as
 * transferências entre contas à Ordem. Os gastos têm a sua própria regra
 * (`regras-gastos.ts`). Criar contas e planos, investir, resgatar e registar
 * ações continuam livres.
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

/** Depósitos (e acertos do formulário de depósito) não precisam de plano. */
export function movimentoPrecisaDePlano(tipoOperacao: unknown): boolean {
  return tipoOperacao !== 'Depósito' && tipoOperacao !== 'Acerto'
}

/** Transferências entre contas à Ordem não precisam de plano. */
export function transferenciaPrecisaDePlano(ctx: ContextoBD, corpo: Record<string, unknown>): boolean {
  const contas = ctx.consultar('SELECT tipo_de_conta FROM Conta WHERE id_conta IN (?, ?)', [
    Number(corpo.id_conta_origem),
    Number(corpo.id_conta_destino),
  ])
  return !(contas.length === 2 && contas.every((c) => c.tipo_de_conta === 'Ordem'))
}

/** Movimentos e transferências: a data tem de cair no mês do plano Ativo. */
export function exigirPlanoAtivoData(ctx: ContextoBD, data: unknown) {
  const texto = typeof data === 'string' ? data : ''
  if (texto.length < 10 || !ehPlanoAtivo(ctx, mesAnoDaData(texto))) throw new ErroRecurso(ERRO_OPERACAO_SEM_PLANO)
}
