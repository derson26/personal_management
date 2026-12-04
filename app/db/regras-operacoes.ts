/**
 * O plano controla as operações financeiras (aplicado no servidor):
 *
 * - rendimentos (criar/atualizar): o `mes_ano` tem de ser o do plano **Ativo**;
 *   o tipo «Por Categoria» exige a categoria (Necessidade, Lazer ou Poupança);
 * - movimentos do extrato (criar/atualizar) e transferências: a data tem de
 *   cair no mês do plano **Ativo**.
 *
 * Não precisam de plano: depósitos (e o acerto do mesmo formulário) e as
 * transferências entre contas à Ordem. Os gastos têm a sua própria regra
 * (`regras-gastos.ts`). Criar contas e planos, investir, resgatar e registar
 * ações continuam livres.
 */
import { ErroRecurso, type ContextoBD, type Linha } from './repositorio'
import { ERRO_MOEDA_CONTA, siglaDaConta } from './regras-gastos'
import { registarCambioSeNaoExistir } from './cambios'

export const ERRO_RENDIMENTO_SEM_PLANO = 'Só podes registar rendimentos no plano ativo.'
export const ERRO_TIPO_RENDIMENTO =
  'Depósitos e transferências bancárias não são rendimentos do plano: regista-os no extrato da conta.'
/** Tipos de rendimento aceites (os outros que a BD ainda conhece passaram para o extrato). */
const TIPOS_RENDIMENTO_ACEITES = new Set(['Salario', 'Por Categoria', 'Outros Rendimentos'])
export const ERRO_CATEGORIA_RENDIMENTO = 'Escolhe a categoria do rendimento (Necessidade, Lazer ou Poupança).'
const CATEGORIAS_RENDIMENTO = new Set(['Necessidade', 'Lazer', 'Poupanca'])
export const ERRO_OPERACAO_SEM_PLANO =
  'Só podes registar movimentos e transferências no mês do plano ativo. Cria o plano primeiro.'

/** `AAAA-MM-DD` → `MM-AAAA`. */
export function mesAnoDaData(data: string): string {
  return `${data.slice(5, 7)}-${data.slice(0, 4)}`
}

/** Há um plano Ativo neste mês, na moeda indicada? (um plano por mês e por moeda) */
function ehPlanoAtivo(ctx: ContextoBD, mesAno: string, sigla: string): boolean {
  const plano = ctx.consultar('SELECT estado FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  return plano?.estado === 'Ativo'
}

/**
 * Rendimentos: só no plano Ativo do mês, na moeda da conta. `atual` é o
 * rendimento antes de atualizar.
 */
export function exigirPlanoAtivoRendimento(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null) {
  if (corpo.tipo_de_rendimento !== undefined && !TIPOS_RENDIMENTO_ACEITES.has(String(corpo.tipo_de_rendimento))) {
    throw new ErroRecurso(ERRO_TIPO_RENDIMENTO)
  }
  // «Por Categoria»: a categoria é obrigatória; nos outros tipos fica sempre a NULL.
  const tipo = corpo.tipo_de_rendimento ?? atual?.tipo_de_rendimento
  if (tipo === 'Por Categoria') {
    const categoria = corpo.categoria !== undefined ? corpo.categoria : atual?.categoria
    if (!CATEGORIAS_RENDIMENTO.has(String(categoria))) throw new ErroRecurso(ERRO_CATEGORIA_RENDIMENTO)
  } else if (corpo.categoria != null || (atual?.categoria != null && corpo.tipo_de_rendimento !== undefined)) {
    corpo.categoria = null
  }
  const mesAno = String(corpo.mes_ano ?? atual?.mes_ano ?? '')
  const sigla = siglaDaConta(ctx, corpo.id_conta ?? atual?.id_conta)
  const siglaRendimento = corpo.sigla_da_moeda ?? atual?.sigla_da_moeda
  if (sigla && siglaRendimento !== undefined && siglaRendimento !== sigla) throw new ErroRecurso(ERRO_MOEDA_CONTA)
  if (!ehPlanoAtivo(ctx, mesAno, sigla)) throw new ErroRecurso(ERRO_RENDIMENTO_SEM_PLANO)
}

export const ERRO_POUPANCA_MOEDA = 'A conta Poupança tem de estar ligada a uma conta à Ordem da mesma moeda.'

/** Conta Poupança: a conta à Ordem associada tem de ser da mesma moeda. */
export function exigirMaeNaMesmaMoeda(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null) {
  const tipo = corpo.tipo_de_conta ?? atual?.tipo_de_conta
  const idMae = corpo.id_conta_mae !== undefined ? corpo.id_conta_mae : atual?.id_conta_mae
  if (tipo !== 'Poupança' || idMae === null || idMae === undefined || idMae === '') return
  const sigla = String(corpo.sigla_da_moeda ?? atual?.sigla_da_moeda ?? '')
  if (siglaDaConta(ctx, idMae) !== sigla) throw new ErroRecurso(ERRO_POUPANCA_MOEDA)
}

export const ERRO_MOEDA_ACAO = 'Moeda da ação inválida.'
export const ERRO_TAXA_CAMBIO_ACAO =
  'Indica a taxa de câmbio da ação (quanto vale 1 unidade da moeda da ação na moeda da conta).'

/**
 * Ações (posições): a moeda do ativo fica sempre gravada (por omissão, a da
 * conta). Numa moeda diferente da conta a taxa de câmbio é obrigatória (> 0);
 * na mesma moeda fica a NULL. `atual` é a ação antes de atualizar.
 */
export function normalizarMoedaPosicao(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null) {
  const siglaConta = siglaDaConta(ctx, corpo.id_conta ?? atual?.id_conta)
  // Conta inexistente: o repositório recusa a escrita (chave estrangeira).
  if (!siglaConta) return
  const pedida = corpo.sigla_da_moeda !== undefined ? corpo.sigla_da_moeda : atual?.sigla_da_moeda
  const sigla = pedida === null || pedida === undefined || pedida === '' ? siglaConta : String(pedida).trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(sigla)) throw new ErroRecurso(ERRO_MOEDA_ACAO)
  corpo.sigla_da_moeda = sigla
  if (sigla === siglaConta) {
    corpo.taxa_cambio = null
    return
  }
  const taxa = Number(corpo.taxa_cambio !== undefined ? corpo.taxa_cambio : atual?.taxa_cambio)
  if (!Number.isFinite(taxa) || taxa <= 0) throw new ErroRecurso(ERRO_TAXA_CAMBIO_ACAO)
  corpo.taxa_cambio = taxa
  // A taxa fica nos câmbios do utilizador, se o par ainda não existir (se a escrita
  // da ação falhar, o servidor descarta a operação inteira).
  registarCambioSeNaoExistir(ctx, sigla, siglaConta, taxa)
}

/** Depósitos (e acertos do formulário de depósito) não precisam de plano. */
export function movimentoPrecisaDePlano(tipoOperacao: unknown): boolean {
  return tipoOperacao !== 'Depósito' && tipoOperacao !== 'Acerto'
}

/** Transferências entre contas à Ordem e/ou carteiras físicas não precisam de plano. */
export function transferenciaPrecisaDePlano(ctx: ContextoBD, corpo: Record<string, unknown>): boolean {
  const contas = ctx.consultar('SELECT tipo_de_conta FROM Conta WHERE id_conta IN (?, ?)', [
    Number(corpo.id_conta_origem),
    Number(corpo.id_conta_destino),
  ])
  return !(
    contas.length === 2 && contas.every((c) => c.tipo_de_conta === 'Ordem' || c.tipo_de_conta === 'Carteira')
  )
}

/**
 * Movimentos e transferências: a data tem de cair no mês do plano Ativo da
 * moeda da conta (`idConta`: a conta do movimento ou a de origem).
 */
export function exigirPlanoAtivoData(ctx: ContextoBD, data: unknown, idConta: unknown) {
  const texto = typeof data === 'string' ? data : ''
  const sigla = siglaDaConta(ctx, idConta)
  if (texto.length < 10 || !ehPlanoAtivo(ctx, mesAnoDaData(texto), sigla)) {
    throw new ErroRecurso(ERRO_OPERACAO_SEM_PLANO)
  }
}
