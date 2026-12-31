/**
 * O plano controla as operações financeiras (aplicado no servidor):
 *
 * - rendimentos (criar/atualizar): o `mes_ano` tem de ser o do plano **Ativo**;
 *   o tipo «Por Categoria» exige a categoria (Necessidade, Lazer ou Poupança);
 * - movimentos do extrato (criar/atualizar) e transferências: precisam de um
 *   plano **Ativo** na moeda da conta, mas **não dependem da data** (uma
 *   transferência esquecida de um mês anterior, ou feita ainda em novembro
 *   depois de criar o plano de dezembro, é aceite e conta para o plano Ativo);
 * - transferências: nunca com data futura (só se regista o que já aconteceu).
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
  'Não tens um plano ativo na moeda desta conta. Cria o plano antes de registar esta operação.'
export const ERRO_DATA_FUTURA =
  'A data não pode ser futura: só podes registar transferências que já aconteceram.'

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
 * Tipo de um rendimento (ou de um lembrete de rendimento). «Por Categoria»: a
 * categoria é obrigatória; nos outros tipos fica sempre a NULL.
 */
export function normalizarTipoRendimento(corpo: Record<string, unknown>, atual: Linha | null) {
  if (corpo.tipo_de_rendimento !== undefined && !TIPOS_RENDIMENTO_ACEITES.has(String(corpo.tipo_de_rendimento))) {
    throw new ErroRecurso(ERRO_TIPO_RENDIMENTO)
  }
  const tipo = corpo.tipo_de_rendimento ?? atual?.tipo_de_rendimento
  if (tipo === 'Por Categoria') {
    const categoria = corpo.categoria !== undefined ? corpo.categoria : atual?.categoria
    if (!CATEGORIAS_RENDIMENTO.has(String(categoria))) throw new ErroRecurso(ERRO_CATEGORIA_RENDIMENTO)
  } else if (corpo.categoria != null || (atual?.categoria != null && corpo.tipo_de_rendimento !== undefined)) {
    corpo.categoria = null
  }
}

/**
 * Rendimentos: só no plano Ativo do mês, na moeda da conta. `atual` é o
 * rendimento antes de atualizar.
 */
export function exigirPlanoAtivoRendimento(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null) {
  normalizarTipoRendimento(corpo, atual)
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

/**
 * Grava a data/hora (UTC) da última atualização de uma ação, ao registar e em cada
 * edição. Não é uma coluna escrevível: quem a define é sempre o servidor.
 */
export function marcarAtualizacaoPosicao(ctx: ContextoBD, linha: Linha): Linha {
  ctx.executar("UPDATE Posicao_Investimento SET atualizado_em = datetime('now') WHERE id_posicao = ?", [
    linha.id_posicao as number,
  ])
  const [gravada] = ctx.consultar('SELECT atualizado_em FROM Posicao_Investimento WHERE id_posicao = ?', [
    linha.id_posicao as number,
  ])
  return { ...linha, atualizado_em: gravada?.atualizado_em ?? null }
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

/** `mes_ano` do plano Ativo na moeda indicada (ou `null` se não houver). */
export function mesDoPlanoAtivo(ctx: ContextoBD, sigla: string): string | null {
  const plano = ctx.consultar("SELECT mes_ano FROM Plano WHERE sigla_da_moeda = ? AND estado = 'Ativo'", [sigla])[0]
  return plano ? String(plano.mes_ano) : null
}

/**
 * Movimentos e transferências: tem de haver um plano Ativo na moeda da conta
 * (`idConta`: a conta do movimento ou a de origem). A data não conta: o
 * movimento passa a contar para o plano Ativo. Devolve o `mes_ano` desse plano.
 */
export function exigirPlanoAtivo(ctx: ContextoBD, idConta: unknown): string {
  const mesAno = mesDoPlanoAtivo(ctx, siglaDaConta(ctx, idConta))
  if (!mesAno) throw new ErroRecurso(ERRO_OPERACAO_SEM_PLANO)
  return mesAno
}

/**
 * Hoje (`AAAA-MM-DD`) no fuso mais adiantado do mundo (UTC+14): o servidor não
 * sabe o fuso de quem regista, por isso só recusa o que é futuro em qualquer
 * fuso. O formulário limita ao dia de hoje local (`max`).
 */
export function hojeMaisAdiantado(agora: Date = new Date()): string {
  return new Date(agora.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** Transferências: só o que já aconteceu (nunca com data futura). */
export function exigirDataNaoFutura(data: unknown, agora: Date = new Date()) {
  if (typeof data === 'string' && data.length >= 10 && data.slice(0, 10) > hojeMaisAdiantado(agora)) {
    throw new ErroRecurso(ERRO_DATA_FUTURA)
  }
}
