export type Plano = {
  mes_ano: string
  moeda: string
  sigla_da_moeda: string
  estado: 'Ativo' | 'Anterior' | 'Arquivado'
}

export type PercentagensPlano = {
  id_percentagem_plano: number
  mes_ano: string
  percentagem_lazer: number
  percentagem_poupanca: number
  percentagem_necessidade: number
  reforco_lazer: number
  reforco_poupanca: number
  reforco_necessidade: number
}

export type Conta = {
  id_conta: number
  moeda: string
  sigla_da_moeda: string
  tipo_de_conta: string
  iban_id: string
  valor: number
  valor_investido: number
  valor_atual: number
  nome: string
  id_conta_mae: number | null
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
  conta_nome?: string | null
}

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
  conta_nome?: string | null
}

export type Desafio = {
  id_desafio: number
  capital_inicial: number
  objetivo_final: number
  esforco_mensal: number
  mes_inicio: number
  ano_inicio: number
  mes_fim: number
  ano_fim: number
  saldo_acumulado: number
}

export type DepositoDesafio = {
  id_deposito_plano_desafio: number
  id_desafio: number
  mes_ano_pretacao: string | null
  valor_a_depositar: number
  realizado: number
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
