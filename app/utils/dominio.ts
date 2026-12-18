/** Valores permitidos pelo schema (CHECK constraints da base de dados). */

import type { ChaveMensagem } from '~/i18n/pt'
import type { Movimento } from '~/types/dominio'

export const TIPOS_DE_CONTA = ['Ordem', 'Carteira', 'Poupança', 'Refeição', 'Investimento'] as const

/**
 * A carteira física / bolso não tem IBAN/ID. A coluna `iban_id` é obrigatória na
 * BD, por isso guarda este valor fixo, que nunca é mostrado (ver `ibanVisivel`).
 */
export const IBAN_CARTEIRA = 'Carteira física'

/** IBAN/ID a mostrar de uma conta ('' na carteira física / bolso, que não o tem). */
export function ibanVisivel(conta: { tipo_de_conta: string; iban_id: string }): string {
  return conta.tipo_de_conta === 'Carteira' ? '' : conta.iban_id
}

/**
 * Conta de dinheiro «corrente»: à Ordem ou Carteira física / bolso. A carteira
 * funciona como uma conta à Ordem, exceto que não tem Poupanças ligadas nem
 * levantamentos (o levantamento é da conta à Ordem para a carteira).
 */
export function ehContaCorrente(conta: { tipo_de_conta: string }): boolean {
  return conta.tipo_de_conta === 'Ordem' || conta.tipo_de_conta === 'Carteira'
}

/** Subtipos de uma conta Poupança (obrigatório ao criar/editar uma Poupança). */
export const SUBTIPOS_DE_CONTA_POUPANCA = [
  'Poupança Normal',
  'Poupança Investimento',
  'Poupança Seguro',
] as const

/**
 * Conta "de investimento": o tipo `Investimento` (corretora, sem conta à Ordem) ou
 * uma `Poupança` do subtipo `Poupança Investimento` (banco tradicional, atrelada a
 * uma conta à Ordem). Ambos partilham as mesmas caraterísticas: valor líquido,
 * valor investido, valor atual, variação e posições.
 */
export function ehContaInvestimento(conta: {
  tipo_de_conta: string
  subtipo_de_conta?: string | null
}): boolean {
  return (
    conta.tipo_de_conta === 'Investimento' ||
    (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
  )
}

/** Conta que contribui para a base poupada/investida: Poupança (qualquer subtipo) ou Investimento. */
export function ehContaPoupancaOuInvestimento(conta: { tipo_de_conta: string }): boolean {
  return conta.tipo_de_conta === 'Poupança' || conta.tipo_de_conta === 'Investimento'
}

export const TIPOS_DE_GASTO = ['Necessidade', 'Lazer', 'Poupanca'] as const

/**
 * Tipos que o formulário de gastos deixa escolher: já não se inserem gastos de
 * Poupança (a BD continua a aceitá-los e os antigos continuam visíveis/filtráveis).
 */
export const TIPOS_DE_GASTO_INSERIR = ['Necessidade', 'Lazer'] as const

export const SUBTIPOS_DE_GASTO = [
  'Habitação',
  'Alimentação',
  'Transporte',
  'Saúde',
  'Educação',
  'Comunicação e Subscrição',
  'Pessoais',
  'Financeiros / Obrigações',
  'Outros',
] as const

/**
 * Os cartões das contas de **Refeição** são só para alimentação: os gastos
 * numa conta Refeição só aceitam este subtipo (o formulário e o servidor).
 */
export const SUBTIPO_GASTO_REFEICAO = 'Alimentação'

/** Subtipos de gasto que se podem escolher para uma conta deste tipo. */
export function subtiposDeGastoParaConta(tipoDeConta: string | null | undefined): readonly string[] {
  return tipoDeConta === 'Refeição' ? [SUBTIPO_GASTO_REFEICAO] : SUBTIPOS_DE_GASTO
}

/**
 * Tipos de rendimento do plano (repartidos por Necessidade, Lazer e Poupança).
 * Depósitos e transferências bancárias não são rendimentos: são movimentos do
 * extrato da conta (`/contas/movimentar`) e só aumentam o saldo.
 */
export const TIPOS_DE_RENDIMENTO = ['Salario', 'Por Categoria', 'Outros Rendimentos'] as const

/**
 * Rendimento «Por Categoria»: não é repartido pelas percentagens; entra todo como
 * reforço da categoria escolhida (Necessidade, Lazer ou Poupança).
 */
export const TIPO_RENDIMENTO_POR_CATEGORIA = 'Por Categoria'

/** Chave i18n do nome de cada tipo de rendimento (o valor da BD não tem acentos: «Salario»). */
const CHAVE_TIPO_RENDIMENTO: Record<string, ChaveMensagem> = {
  Salario: 'rendimentos.tipoSalario',
  'Por Categoria': 'rendimentos.tipoPorCategoria',
  'Outros Rendimentos': 'rendimentos.tipoOutros',
}

/** Nome do tipo de rendimento para mostrar (traduzido; tipos antigos ficam como estão). */
export function rotuloTipoRendimento(tipo: string, t: (chave: ChaveMensagem) => string): string {
  const chave = CHAVE_TIPO_RENDIMENTO[tipo]
  return chave ? t(chave) : tipo
}
export const CATEGORIAS_RENDIMENTO = ['Necessidade', 'Lazer', 'Poupanca'] as const

/** Chave i18n do nome de cada categoria do plano. */
export const CHAVE_CATEGORIA: Record<string, ChaveMensagem> = {
  Necessidade: 'comum.necessidades',
  Lazer: 'comum.lazer',
  Poupanca: 'comum.poupanca',
}

export const ESTADOS_PLANO = ['Ativo', 'Anterior', 'Arquivado'] as const

export const TIPOS_POSICAO = ['Ação', 'ETF', 'Fundo', 'Obrigação', 'Cripto', 'Outro'] as const

/** Estratégia do utilizador para cada ação (posição). */
export const ESTRATEGIAS_POSICAO = ['Manter', 'Acumular'] as const

/** Capitalização de mercado de cada ação (posição). */
export const CAPITALIZACOES_POSICAO = ['Nano Cap', 'Micro Cap', 'Small Cap', 'Mid Cap', 'Large Cap', 'Mega Cap'] as const

export const TIPOS_OPERACAO = [
  'Transferência',
  'Depósito',
  'Levantamento',
  'Pagamento',
  'Débito Direto',
  'Juros',
  'Comissão',
  'Acerto',
  'Outro',
] as const

export const CLASSE_TIPO_GASTO: Record<string, string> = {
  Necessidade: 'badge--necessidade',
  Lazer: 'badge--lazer',
  Poupanca: 'badge--poupanca',
}

export const CLASSE_ESTADO: Record<string, string> = {
  Ativo: 'badge--ativo',
  Anterior: 'badge--anterior',
  Arquivado: 'badge--arquivado',
}

/** Ordem de apresentação dos tipos de conta (dropdowns agrupados por categoria). */
export const ORDEM_TIPOS_CONTA = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição'] as const

/** Nome legível de cada tipo de conta. */
export const NOMES_TIPO_CONTA: Record<string, string> = {
  Ordem: 'Conta à Ordem',
  Carteira: 'Carteira Física / Bolso',
  Poupança: 'Conta Poupança',
  Investimento: 'Conta Poupança Investimento',
  Refeição: 'Conta Refeição',
}

/** Nome curto de cada tipo de conta (dropdown "Tipo de conta"). */
export const NOMES_CURTOS_TIPO_CONTA: Record<string, string> = {
  Ordem: 'Ordem',
  Carteira: 'Carteira Física / Bolso',
  Poupança: 'Poupança',
  Investimento: 'Poupança Investimento',
  Refeição: 'Refeição',
}

/** Agrupa contas por `tipo_de_conta` na ordem de apresentação (para `<optgroup>`). */
export function agruparContasPorTipo<T extends { tipo_de_conta: string }>(
  contas?: T[] | null,
): { tipo: string; contas: T[] }[] {
  const lista = contas ?? []
  const grupos: { tipo: string; contas: T[] }[] = []
  const vistos = new Set<string>()

  for (const tipo of ORDEM_TIPOS_CONTA) {
    const doTipo = lista.filter((conta) => conta.tipo_de_conta === tipo)
    if (doTipo.length) {
      grupos.push({ tipo, contas: doTipo })
      vistos.add(tipo)
    }
  }
  // Tipos fora da ordem (defensivo) — mantém tudo visível.
  for (const conta of lista) {
    if (!vistos.has(conta.tipo_de_conta)) {
      grupos.push({
        tipo: conta.tipo_de_conta,
        contas: lista.filter((c) => c.tipo_de_conta === conta.tipo_de_conta),
      })
      vistos.add(conta.tipo_de_conta)
    }
  }

  return grupos
}

/**
 * IDs dos créditos "protegidos": têm, na MESMA conta, débitos posteriores que
 * ainda não foram repostos (o "net" dos movimentos seguintes é negativo). Não
 * podem ser apagados nem reduzidos sem antes repor o saldo.
 *
 * O saldo é por conta, por isso os movimentos são agrupados por `id_conta` (um
 * débito noutra conta não protege um crédito desta). A proteção é calculada
 * percorrendo a conta do fim para o início, acumulando o net posterior.
 */
export function calcularMovimentosProtegidos(movimentos: Movimento[]): Set<number> {
  const porConta = new Map<number, Movimento[]>()
  for (const mov of movimentos) {
    porConta.set(mov.id_conta, [...(porConta.get(mov.id_conta) ?? []), mov])
  }

  const protegidos = new Set<number>()
  for (const movs of porConta.values()) {
    // Ordena por data e, dentro do dia, por id — como o `saldo_apos` da BD.
    const ordenados = [...movs].sort((a, b) => {
      const da = a.data ?? ''
      const db = b.data ?? ''
      if (da !== db) return da < db ? -1 : 1
      return a.id_movimento - b.id_movimento
    })
    let netPosterior = 0
    for (let i = ordenados.length - 1; i >= 0; i--) {
      const mov = ordenados[i]!
      if (mov.valor > 0 && netPosterior < 0) protegidos.add(mov.id_movimento)
      netPosterior += mov.valor
    }
  }
  return protegidos
}
