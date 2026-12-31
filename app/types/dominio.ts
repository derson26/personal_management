export type Plano = {
  /** «MM-AAAA|SIGLA»: um plano por mês e por moeda. */
  id_plano: string
  mes_ano: string
  moeda: string
  sigla_da_moeda: string
  estado: 'Ativo' | 'Anterior' | 'Arquivado'
  /** Poupança total quando o plano foi criado (fixa; null nos planos antigos). */
  poupanca_inicial?: number | null
  poupanca_inicial_em?: string | null
}

export type PercentagensPlano = {
  id_percentagem_plano: number
  mes_ano: string
  sigla_da_moeda: string
  percentagem_lazer: number
  percentagem_poupanca: number
  percentagem_necessidade: number
  reforco_lazer: number
  reforco_poupanca: number
  reforco_necessidade: number
}

/** Histórico dos reforços do plano (uma linha por alteração; gravado pelo servidor). */
export type ReforcoPlano = {
  id_reforco: number
  mes_ano: string
  sigla_da_moeda: string
  categoria: 'Necessidade' | 'Lazer'
  /** Diferença em cêntimos (positiva ao reforçar, negativa ao baixar). */
  valor: number
  /** Reforço total da categoria depois desta alteração. */
  reforco_apos: number
  inserido_por: string | null
  inserido_em: string
}

/** Taxa de câmbio da análise integrada: 1 `sigla_destino` = `valor` `sigla_moeda`. */
export type TaxaCambio = {
  id_taxa: number
  sigla_destino: string
  sigla_moeda: string
  valor: number
  atualizado_em: string
}

export type Conta = {
  id_conta: number
  moeda: string
  sigla_da_moeda: string
  tipo_de_conta: string
  subtipo_de_conta: string | null
  iban_id: string
  valor: number
  valor_investido: number
  valor_atual: number
  nome: string
  id_conta_mae: number | null
  /** Última alteração do valor (trigger). */
  atualizado_em?: string | null
}

export type Gasto = {
  id_gasto: number
  mes_ano: string
  id_conta: number
  moeda: string
  sigla_da_moeda: string
  tipo_de_gasto: string
  subtipo: string
  valor: number
  descricao: string
  data: string | null
  /** Quem inseriu (nome ou email da conta); NULL nos registos antigos. */
  inserido_por?: string | null
  /** Quando foi inserido (UTC, «AAAA-MM-DD HH:MM:SS»); NULL nos registos antigos. */
  inserido_em?: string | null
  /** «Pendente» não debita a conta; ausente numa fotografia antiga = «Efetuado». */
  estado?: EstadoLancamento
  conta_nome?: string | null
}

/** Estado de um gasto ou de uma transferência. */
export type EstadoLancamento = 'Pendente' | 'Efetuado'

/** Transferência por efetuar (não mexe em saldos nem cria movimentos). */
export type TransferenciaPendente = {
  id_pendente: number
  id_conta_origem: number
  id_conta_destino: number
  /** Valor na moeda da conta de origem. */
  valor: number
  taxa: number
  /** Quanto vale 1 unidade da moeda de origem na de destino (só entre moedas). */
  cambio: number | null
  data: string
  descricao: string
  inserido_por?: string | null
  inserido_em?: string | null
}

/** Campos comuns dos lembretes de gastos e de rendimentos: um aviso com a data, por plano. */
type LembreteBase = {
  id_lembrete: number
  mes_ano: string
  moeda: string
  sigla_da_moeda: string
  valor: number
  descricao: string
  /** Data do lembrete, «AAAA-MM-DD». */
  data: string
  inserido_por?: string | null
  inserido_em?: string | null
}

export type EstadoLembreteGasto = 'Pago' | 'Não Pago'

/** Lembrete de gasto (débito fixo, pagamento, ...). */
export type LembreteGasto = LembreteBase & {
  tipo_de_gasto: string
  subtipo: string
  /** Falta nas fotografias guardadas antes desta coluna (= «Não Pago»). */
  estado?: EstadoLembreteGasto
  /** Gasto que lhe deu origem («Adicionar aos Lembretes»). */
  id_gasto?: number | null
}

export type EstadoLembreteRendimento = 'Recebido' | 'Não Recebido'

/** Lembrete de rendimento (salário, ...). */
export type LembreteRendimento = LembreteBase & {
  tipo_de_rendimento: string
  /** Só no tipo «Por Categoria». */
  categoria: string | null
  estado?: EstadoLembreteRendimento
  /** Rendimento que lhe deu origem («Adicionar aos Lembretes»). */
  id_rendimento?: number | null
}

export type Lembrete = LembreteGasto | LembreteRendimento

export type Rendimento = {
  id_rendimento: number
  mes_ano: string
  id_conta: number
  moeda: string
  sigla_da_moeda: string
  tipo_de_rendimento: string
  valor: number
  descricao: string
  data: string | null
  /** Quem inseriu (nome ou email da conta); NULL nos registos antigos. */
  inserido_por?: string | null
  /** Quando foi inserido (UTC, «AAAA-MM-DD HH:MM:SS»); NULL nos registos antigos. */
  inserido_em?: string | null
  /** Só no tipo «Por Categoria»: a categoria que o rendimento reforça. */
  categoria?: 'Necessidade' | 'Lazer' | 'Poupanca' | null
  conta_nome?: string | null
}

export type Desafio = {
  id_desafio: number
  moeda: string
  sigla_da_moeda: string
  percentagem: number
  data_fim: string
  /** Data de início (AAAA-MM-DD); null em bases muito antigas. */
  data_inicio: string | null
  valor_base: number
  duracao: number
  valor_retorno: number
  total_vencimento: number
  criado_em: string
}

/** Contribuição de uma conta para a base de cálculo de uma moeda. */
export type ContaBase = {
  id_conta: number
  nome: string
  base: number
  /** Disponível para utilização imediata (saldo da Poupança Normal; saldo líquido das contas de investimento). */
  disponivel: number
  /** Valor atual da carteira de investimento (0 nas poupanças). */
  carteira: number
}

/** Base de cálculo (poupança + investimento) de uma moeda. */
export type ValorBasePorMoeda = {
  moeda: string
  sigla_da_moeda: string
  poupanca: number
  investimento: number
  /** Valor líquido: o que está nas contas Poupança Normal (não investido). */
  liquido: number
  valor_base: number
  contas: ContaBase[]
}

export type PosicaoInvestimento = {
  id_posicao: number
  id_conta: number
  tipo: string
  ticker: string
  nome: string | null
  isin: string | null
  industria: string | null
  quantidade: number
  data_compra: string | null
  /** Preço médio por unidade (cêntimos, moeda da conta). */
  preco_medio: number | null
  /** Preço Ao Qual Venderia Hoje (PAQVH), por unidade (cêntimos). */
  preco_venda_hoje: number | null
  /** Último preço (last price) por unidade (cêntimos, moeda do ativo). */
  preco_ultimo: number | null
  estrategia: string | null
  /** Capitalização de mercado (`CAPITALIZACOES_POSICAO`); NULL = sem. */
  capitalizacao: string | null
  /** País do ativo (opcional). */
  pais: string | null
  /** Bolsa de negociação: nome (ex.: NASDAQ) e código (ex.: XNAS); opcionais. */
  bolsa_nome: string | null
  bolsa_codigo: string | null
  /** Moeda do ativo (os preços estão nesta moeda); NULL = moeda da conta. */
  sigla_da_moeda: string | null
  /** Taxa de câmbio manual: 1 unidade da moeda do ativo = `taxa_cambio` da moeda da conta. */
  taxa_cambio: number | null
  /** Última atualização (UTC), gravada pelo servidor; NULL nas antigas ainda não editadas. */
  atualizado_em?: string | null
}

export type Movimento = {
  id_movimento: number
  id_conta: number
  tipo_operacao: string
  data: string
  descricao: string
  valor: number
  saldo_apos: number
  criado_em: string
  origem: 'Gasto' | 'Rendimento' | null
  origem_id: number | null
  origem_investimento: number
  id_conta_contraparte: number | null
  id_transferencia: number | null
  /** Plano (MM-AAAA) para o qual a transferência conta; NULL = mês da data. */
  mes_plano?: string | null
}

export type ResumoPorTipo = {
  tipo_de_gasto: string
  total: number
}

export type Painel = {
  plano: Plano | null
  percentagens: PercentagensPlano | null
  planos: Plano[]
  contas: Conta[]
  saldoTotal: number
  gastos: number
  rendimentos: number
  porTipo: ResumoPorTipo[]
  gastosDoMes: Gasto[]
  rendimentosDoMes: Rendimento[]
  desafios: Desafio[]
}
