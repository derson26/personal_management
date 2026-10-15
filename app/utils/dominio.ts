/** Valores permitidos pelo schema (CHECK constraints da base de dados). */

export const TIPOS_DE_CONTA = ['Ordem', 'Poupança', 'Refeição', 'Investimento'] as const

export const TIPOS_DE_GASTO = ['Necessidade', 'Lazer', 'Poupanca'] as const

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

export const TIPOS_DE_RENDIMENTO = [
  'Salario',
  'Transferência Bancária',
  'Deposito',
  'Outros Rendimentos',
] as const

export const ESTADOS_PLANO = ['Ativo', 'Anterior', 'Arquivado'] as const

export const TIPOS_POSICAO = ['Ação', 'ETF', 'Fundo', 'Obrigação', 'Cripto', 'Outro'] as const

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
