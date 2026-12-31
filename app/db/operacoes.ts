/**
 * Operações financeiras de alto nível (investir, resgatar, transferência),
 * portadas dos endpoints `/api/*` do servidor para correrem no worker sobre o
 * `ContextoBD` (sql.js). As regras de negócio continuam nos triggers da BD.
 *
 * Valores monetários em cêntimos; datas em `AAAA-MM-DD`.
 */

import { distribuirPorPercentagens } from '../utils/plano'
import { configRecurso, criarRecurso, ErroRecurso, obterRecurso, type ContextoBD, type Linha } from './repositorio'
import { registarCambioSeNaoExistir } from './cambios'
import { mesDoPlanoAtivo } from './regras-operacoes'

function erro(mensagem: string): ErroRecurso {
  return new ErroRecurso(mensagem, 400)
}

function dataValida(data: unknown): data is string {
  return typeof data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data)
}

/** Decrementa o valor líquido e incrementa o valor investido (com um movimento). */
export function investir(ctx: ContextoBD, corpo: Record<string, unknown>): { ok: true } {
  const idConta = Number(corpo.id_conta)
  const valor = Math.round(Number(corpo.valor))
  const data = dataValida(corpo.data) ? corpo.data : new Date().toISOString().slice(0, 10)

  if (!Number.isInteger(idConta)) throw erro('Conta inválida.')
  if (!Number.isFinite(valor) || valor <= 0) throw erro('O valor tem de ser maior que zero.')

  const conta = ctx.consultar(
    "SELECT valor FROM Conta WHERE id_conta = ? AND (tipo_de_conta = 'Investimento' OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))",
    [idConta],
  )[0] as { valor: number } | undefined

  if (!conta) throw erro('Conta de investimento não encontrada.')
  if (conta.valor < valor) throw erro('Valor líquido insuficiente.')

  const config = configRecurso('movimentos')

  // Transação atómica: cria o movimento (o trigger debita o saldo líquido) e
  // incrementa o valor investido.
  ctx.transacao(() => {
    criarRecurso(ctx, config, {
      id_conta: idConta,
      tipo_operacao: 'Outro',
      data,
      descricao: 'Investimento na carteira',
      valor: -valor,
      origem_investimento: 1,
    })

    ctx.executar('UPDATE Conta SET valor_investido = valor_investido + ? WHERE id_conta = ?', [
      valor,
      idConta,
    ])
  })

  return { ok: true }
}

/** Resgata (total ou parcialmente) o valor investido, creditando o valor líquido. */
export function resgatar(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
): { ok: true; resgatado: number; movimento: Linha } {
  const idConta = Number(corpo.id_conta)
  const data = typeof corpo.data === 'string' ? corpo.data : ''
  const valor = Math.round(Number(corpo.valor))

  if (!Number.isInteger(idConta)) throw erro('Conta inválida.')
  if (!dataValida(data)) throw erro('Indica a data do resgate.')
  if (!Number.isFinite(valor) || valor <= 0) throw erro('O valor a resgatar tem de ser maior que zero.')

  const conta = ctx.consultar(
    "SELECT nome, valor_investido, valor_atual FROM Conta WHERE id_conta = ? AND (tipo_de_conta = 'Investimento' OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))",
    [idConta],
  )[0] as { nome: string; valor_investido: number; valor_atual: number } | undefined

  if (!conta) throw erro('Conta de investimento não encontrada.')

  if (conta.valor_atual <= 0) {
    throw erro('Não há valor para resgatar. Atualiza primeiro o valor atual.')
  }
  if (valor > conta.valor_atual) {
    throw erro('O valor a resgatar não pode exceder o valor atual.')
  }

  // Reduz o valor investido na mesma proporção do valor resgatado.
  const investidoResgatado = Math.round((conta.valor_investido * valor) / conta.valor_atual)
  const novoInvestido = conta.valor_investido - investidoResgatado
  const novoAtual = conta.valor_atual - valor

  const config = configRecurso('movimentos')

  // Transação atómica: credita o valor resgatado (via movimento) e atualiza investido/atual.
  const movimento = ctx.transacao(() => {
    const criado = criarRecurso(ctx, config, {
      id_conta: idConta,
      tipo_operacao: 'Outro',
      data,
      descricao: 'Resgate de investimento',
      valor,
    })

    ctx.executar('UPDATE Conta SET valor_investido = ?, valor_atual = ? WHERE id_conta = ?', [
      novoInvestido,
      novoAtual,
      idConta,
    ])

    return criado
  })

  return { ok: true, resgatado: valor, movimento }
}

/** Saldo disponível em "Necessidade" num dado plano (em cêntimos). */
function saldoDisponivelNecessidade(ctx: ContextoBD, mesAno: string, sigla: string): number {
  const perc = ctx.consultar(
    'SELECT percentagem_necessidade, percentagem_lazer, percentagem_poupanca, reforco_necessidade FROM Percentagem_Plano WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY id_percentagem_plano DESC LIMIT 1',
    [mesAno, sigla],
  )[0] as
    | { percentagem_necessidade: number; percentagem_lazer: number; percentagem_poupanca: number; reforco_necessidade: number }
    | undefined
  if (!perc) return 0

  // Os rendimentos «Por Categoria» não são repartidos: os de Necessidade somam-se inteiros.
  const { total: rendimento, necessidade: rendimentoNecessidade } = ctx.consultar(
    `SELECT COALESCE(SUM(CASE WHEN categoria IS NULL THEN valor END), 0) AS total,
            COALESCE(SUM(CASE WHEN categoria = 'Necessidade' THEN valor END), 0) AS necessidade
       FROM Rendimento WHERE mes_ano = ? AND sigla_da_moeda = ?`,
    [mesAno, sigla],
  )[0] as { total: number; necessidade: number }

  const gastoNecessidade = (
    ctx.consultar(
      "SELECT COALESCE(SUM(valor), 0) AS total FROM Gasto WHERE mes_ano = ? AND sigla_da_moeda = ? AND tipo_de_gasto = 'Necessidade'",
      [mesAno, sigla],
    )[0] as { total: number }
  ).total

  const [base] = distribuirPorPercentagens(rendimento, [
    perc.percentagem_necessidade,
    perc.percentagem_lazer,
    perc.percentagem_poupanca,
  ])
  return base! + perc.reforco_necessidade + rendimentoNecessidade - gastoNecessidade
}

export const ERRO_LEVANTAMENTO_SO_ORDEM = 'Só as contas à Ordem permitem levantamentos.'
export const ERRO_LEVANTAMENTO_TAXA_NEGATIVA = 'A taxa do levantamento não pode ser negativa.'
export const ERRO_LEVANTAMENTO_DATA = 'Indica a data do levantamento.'
export const ERRO_LEVANTAMENTO_SALDO = 'O valor mais a taxa ultrapassam o saldo disponível da conta.'
export const ERRO_LEVANTAMENTO_CARTEIRA = 'Escolhe a carteira física / bolso que recebe o levantamento.'
export const ERRO_LEVANTAMENTO_CARTEIRA_MOEDA = 'A carteira física / bolso tem de ser da mesma moeda da conta à Ordem.'
export const ERRO_TRANSFERENCIA_MOEDA =
  'Só é possível transferir entre moedas diferentes de uma conta à Ordem para outra conta à Ordem.'
export const ERRO_TAXA_SEM_PLANO =
  'Precisas de um plano ativo na moeda da conta de origem para aplicar a taxa de transferência.'
export const ERRO_TRANSFERENCIA_CAMBIO = 'Indica a taxa de câmbio (quanto vale 1 unidade da moeda de origem).'

/** Taxa de câmbio em texto («1 EUR = 24,5 STN»). */
export function textoCambio(siglaOrigem: string, cambio: number, siglaDestino: string): string {
  const numero = String(Number(cambio.toFixed(6))).replace('.', ',')
  return `1 ${siglaOrigem} = ${numero} ${siglaDestino}`
}

export const ERRO_TRANSFERENCIA_CARTEIRA =
  'Uma carteira física / bolso só pode transferir para contas à Ordem, outras carteiras ou uma corretora.'

/** Conta à Ordem ou Carteira física / bolso (dinheiro corrente). */
function ehCorrente(tipo: string): boolean {
  return tipo === 'Ordem' || tipo === 'Carteira'
}

/**
 * Levantamento de uma conta à Ordem para uma Carteira física / bolso da mesma
 * moeda: a conta à Ordem é debitada do valor e a carteira creditada (dois
 * movimentos `Levantamento` ligados, como as duas pernas de uma transferência);
 * a taxa, se houver, sai da conta à Ordem (movimento `Comissão`). Tudo numa só
 * transação. O valor mais a taxa não podem passar o saldo da conta à Ordem.
 */
export function levantamento(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
): { ok: true; movimento: Linha; carteira: Linha; taxa: Linha | null; id_transferencia: number } {
  const idConta = Number(corpo.id_conta)
  const idCarteira = Number(corpo.id_conta_destino)
  const valor = Math.round(Number(corpo.valor))
  const taxa = Math.round(Number(corpo.taxa ?? 0))
  const data = corpo.data
  const descricao = typeof corpo.descricao === 'string' ? corpo.descricao.trim() : ''

  if (!Number.isInteger(idConta)) throw erro('Conta inválida.')
  if (!Number.isFinite(valor) || valor <= 0) throw erro('O valor tem de ser maior que zero.')
  if (!Number.isFinite(taxa) || taxa < 0) throw erro(ERRO_LEVANTAMENTO_TAXA_NEGATIVA)
  if (!dataValida(data)) throw erro(ERRO_LEVANTAMENTO_DATA)

  type ContaLev = { nome: string; tipo_de_conta: string; valor: number; sigla_da_moeda: string }
  const obterConta = (id: number) =>
    ctx.consultar('SELECT nome, tipo_de_conta, valor, sigla_da_moeda FROM Conta WHERE id_conta = ?', [id])[0] as
      | ContaLev
      | undefined
  const conta = obterConta(idConta)
  if (!conta) throw erro('Conta não encontrada')
  if (conta.tipo_de_conta !== 'Ordem') throw erro(ERRO_LEVANTAMENTO_SO_ORDEM)
  const carteira = Number.isInteger(idCarteira) ? obterConta(idCarteira) : undefined
  if (!carteira || carteira.tipo_de_conta !== 'Carteira') throw erro(ERRO_LEVANTAMENTO_CARTEIRA)
  if (carteira.sigla_da_moeda !== conta.sigla_da_moeda) throw erro(ERRO_LEVANTAMENTO_CARTEIRA_MOEDA)
  if (valor + taxa > Number(conta.valor)) throw erro(ERRO_LEVANTAMENTO_SALDO)

  const idTransferencia = obterIdTransferencia(ctx, corpo)
  const config = configRecurso('movimentos')
  return ctx.transacao(() => {
    const movimento = criarRecurso(ctx, config, {
      id_conta: idConta,
      tipo_operacao: 'Levantamento',
      data,
      descricao: descricao || `Levantamento para ${carteira.nome}`,
      valor: -valor,
      id_conta_contraparte: idCarteira,
      id_transferencia: idTransferencia,
    })
    const movimentoCarteira = criarRecurso(ctx, config, {
      id_conta: idCarteira,
      tipo_operacao: 'Levantamento',
      data,
      descricao: descricao || `Levantamento de ${conta.nome}`,
      valor,
      id_conta_contraparte: idConta,
      id_transferencia: idTransferencia,
    })
    const movimentoTaxa =
      taxa > 0
        ? criarRecurso(ctx, config, {
            id_conta: idConta,
            tipo_operacao: 'Comissão',
            data,
            descricao: 'Taxa de levantamento',
            valor: -taxa,
          })
        : null
    return {
      ok: true as const,
      movimento,
      carteira: movimentoCarteira,
      taxa: movimentoTaxa,
      id_transferencia: idTransferencia,
    }
  })
}

type ContaTransferencia = {
  id_conta: number
  nome: string
  tipo_de_conta: string
  id_conta_mae: number | null
  moeda: string
  sigla_da_moeda: string
}

/**
 * Valida uma transferência (contas, valores, data e as regras entre tipos de conta
 * e moedas) e calcula o que entra no destino. Usada ao transferir e ao guardar uma
 * transferência pendente; não olha para o saldo nem para o plano.
 */
function validarTransferencia(ctx: ContextoBD, corpo: Record<string, unknown>) {
  const idOrigem = Number(corpo.id_conta_origem)
  const idDestino = Number(corpo.id_conta_destino)
  const valor = Math.round(Number(corpo.valor))
  const taxa = Math.round(Number(corpo.taxa ?? 0))
  const data = typeof corpo.data === 'string' ? corpo.data : ''
  const descricao = typeof corpo.descricao === 'string' ? corpo.descricao.trim() : ''

  if (!Number.isInteger(idOrigem) || !Number.isInteger(idDestino)) {
    throw erro('Escolhe as contas de origem e destino.')
  }
  if (idOrigem === idDestino) {
    throw erro('A conta de origem e a de destino têm de ser diferentes.')
  }
  if (!Number.isFinite(valor) || valor <= 0) throw erro('O valor tem de ser maior que zero.')
  if (!Number.isFinite(taxa) || taxa < 0) throw erro('A taxa de transferência não pode ser negativa.')
  if (!dataValida(data)) throw erro('Indica a data da transferência.')

  const contas = ctx.consultar(
    'SELECT id_conta, nome, tipo_de_conta, id_conta_mae, moeda, sigla_da_moeda FROM Conta WHERE id_conta IN (?, ?)',
    [idOrigem, idDestino],
  ) as ContaTransferencia[]
  const origem = contas.find((c) => c.id_conta === idOrigem)
  const destino = contas.find((c) => c.id_conta === idDestino)

  if (!origem || !destino) throw erro('Uma das contas indicadas não existe.')

  // Contas de Refeição só aceitam gastos e depósitos (nunca transferências).
  if (origem.tipo_de_conta === 'Refeição' || destino.tipo_de_conta === 'Refeição') {
    throw erro('As contas de Refeição só permitem gastos e depósitos, não transferências.')
  }

  // Uma Poupança só pode transferir para a sua conta à Ordem associada (conta mãe).
  if (origem.tipo_de_conta === 'Poupança' && destino.id_conta !== origem.id_conta_mae) {
    throw erro('Uma conta Poupança só pode transferir para a sua conta à Ordem associada.')
  }

  // Uma conta à Ordem só pode transferir para outras contas à Ordem, carteiras, para uma
  // corretora (Investimento independente) ou para as Poupanças (incluindo
  // investimento) ligadas a ela (conta mãe).
  // A Carteira física / bolso transfere como uma conta à Ordem, mas não tem
  // Poupanças ligadas: só para contas à Ordem, carteiras e corretoras.
  if (
    origem.tipo_de_conta === 'Carteira' &&
    !ehCorrente(destino.tipo_de_conta) &&
    destino.tipo_de_conta !== 'Investimento'
  ) {
    throw erro(ERRO_TRANSFERENCIA_CARTEIRA)
  }
  if (
    origem.tipo_de_conta === 'Ordem' &&
    !ehCorrente(destino.tipo_de_conta) &&
    destino.tipo_de_conta !== 'Investimento' &&
    destino.id_conta_mae !== origem.id_conta
  ) {
    throw erro(
      'Uma conta à Ordem só pode transferir para outras contas à Ordem, carteiras físicas, uma corretora ou as contas Poupança/investimento ligadas a ela.',
    )
  }

  // Moedas diferentes: só entre contas à Ordem, com a taxa de câmbio (quanto vale
  // 1 unidade da moeda de origem na moeda de destino). A origem é debitada do
  // valor na sua moeda e o destino creditado do valor convertido.
  let valorDestino = valor
  let notaCambio = ''
  let cambioUsado = 0
  if (origem.sigla_da_moeda !== destino.sigla_da_moeda) {
    if (origem.tipo_de_conta !== 'Ordem' || destino.tipo_de_conta !== 'Ordem') throw erro(ERRO_TRANSFERENCIA_MOEDA)
    const cambio = Number(corpo.cambio)
    if (!Number.isFinite(cambio) || cambio <= 0) throw erro(ERRO_TRANSFERENCIA_CAMBIO)
    valorDestino = Math.round(valor * cambio)
    if (valorDestino <= 0) throw erro('O valor tem de ser maior que zero.')
    notaCambio = ` (${textoCambio(origem.sigla_da_moeda, cambio, destino.sigla_da_moeda)})`
    cambioUsado = cambio
  }

  return { origem, destino, idOrigem, idDestino, valor, taxa, data, descricao, valorDestino, notaCambio, cambioUsado }
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export function transferencia(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
): { ok: true; origem: Linha; destino: Linha; gasto: Linha | null; id_transferencia: number } {
  const config = configRecurso('movimentos')
  // Identificador estável da transferência (partilhado pelas duas pernas), para
  // poder anulá-la por inteiro e sincronizar a anulação. Se veio no corpo (replay
  // de uma sincronização), preserva-o; caso contrário gera um novo.
  const idTransferencia = obterIdTransferencia(ctx, corpo)
  const { origem, destino, idOrigem, idDestino, valor, taxa, data, descricao, valorDestino, notaCambio, cambioUsado } =
    validarTransferencia(ctx, corpo)

  // Taxa de transferência: é um gasto de Necessidade do plano Ativo da moeda da
  // conta de origem (como a transferência, não depende do mês da data).
  let mesAnoTaxa = ''
  if (taxa > 0) {
    mesAnoTaxa = mesDoPlanoAtivo(ctx, origem.sigla_da_moeda) ?? ''
    if (!mesAnoTaxa) throw erro(ERRO_TAXA_SEM_PLANO)
    if (taxa > saldoDisponivelNecessidade(ctx, mesAnoTaxa, origem.sigla_da_moeda)) {
      throw erro('Orçamento de Necessidade insuficiente para a taxa de transferência.')
    }
  }

  const movimentoOrigem = {
    id_conta: idOrigem,
    tipo_operacao: 'Transferência',
    data,
    descricao: (descricao || `Transferência para ${destino.nome}`) + notaCambio,
    valor: -valor,
    id_conta_contraparte: idDestino,
    id_transferencia: idTransferencia,
  }
  const movimentoDestino = {
    id_conta: idDestino,
    tipo_operacao: 'Transferência',
    data,
    descricao: (descricao || `Transferência de ${origem.nome}`) + notaCambio,
    valor: valorDestino,
    id_conta_contraparte: idOrigem,
    id_transferencia: idTransferencia,
  }

  const configGastos = configRecurso('gastos')

  // Transação atómica: transferência + (se aplicável) o gasto da taxa.
  const resultado = ctx.transacao(() => {
    const resOrigem = criarRecurso(ctx, config, movimentoOrigem)
    const resDestino = criarRecurso(ctx, config, movimentoDestino)
    // A taxa usada fica nos câmbios do utilizador, se o par ainda não existir.
    if (cambioUsado > 0) {
      registarCambioSeNaoExistir(ctx, origem.sigla_da_moeda, destino.sigla_da_moeda, cambioUsado)
    }
    // Cada perna conta para o plano Ativo da moeda da sua conta (`mes_plano`),
    // não para o mês da data (ex.: feita em novembro com o plano de dezembro já criado).
    for (const [linha, conta] of [
      [resOrigem, origem],
      [resDestino, destino],
    ] as const) {
      const mesPlano = mesDoPlanoAtivo(ctx, conta.sigla_da_moeda)
      ctx.executar('UPDATE Movimento SET mes_plano = ? WHERE id_movimento = ?', [mesPlano, linha.id_movimento])
      linha.mes_plano = mesPlano
    }
    let gasto: Linha | null = null
    if (taxa > 0) {
      gasto = criarRecurso(ctx, configGastos, {
        mes_ano: mesAnoTaxa,
        id_conta: idOrigem,
        moeda: origem.moeda,
        sigla_da_moeda: origem.sigla_da_moeda,
        tipo_de_gasto: 'Necessidade',
        subtipo: 'Financeiros / Obrigações',
        valor: taxa,
        descricao: `Taxa de transferência da conta ${origem.nome} para ${destino.nome}`,
        data,
      })
    }
    return { origem: resOrigem, destino: resDestino, gasto }
  })

  return { ok: true, id_transferencia: idTransferencia, ...resultado }
}

const CAMPOS_PENDENTE = ['id_conta_origem', 'id_conta_destino', 'valor', 'taxa', 'cambio', 'data', 'descricao'] as const

/** Campos de uma transferência pendente: os do `corpo` por cima dos de `atual`. */
function camposDaPendente(atual: Linha | null, corpo: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(CAMPOS_PENDENTE.map((c) => [c, corpo[c] !== undefined ? corpo[c] : atual?.[c]]))
}

/**
 * Transferência pendente (criar/atualizar): as mesmas validações da transferência,
 * exceto saldo, plano e data futura (verificados ao efetuar). Entre contas da
 * mesma moeda a taxa de câmbio fica a NULL.
 */
export function normalizarTransferenciaPendente(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
  atual: Linha | null,
): void {
  const { origem, destino } = validarTransferencia(ctx, camposDaPendente(atual, corpo))
  if (origem.sigla_da_moeda === destino.sigla_da_moeda) corpo.cambio = null
}

/**
 * Passa uma transferência pendente a «Efetuado»: apaga-a e faz a transferência com
 * os seus dados (`corpo` pode alterá-los), na mesma transação. `verificar` aplica as
 * regras do servidor (data e plano) aos dados finais.
 */
export function efetuarTransferencia(
  ctx: ContextoBD,
  idPendente: number,
  corpo: Record<string, unknown> = {},
  verificar: (dados: Record<string, unknown>) => void = () => {},
): ReturnType<typeof transferencia> {
  const pendente = obterRecurso(ctx, configRecurso('transferencias-pendentes'), idPendente)
  const dados = camposDaPendente(pendente, corpo)
  verificar(dados)
  return ctx.transacao(() => {
    ctx.executar('DELETE FROM Transferencia_Pendente WHERE id_pendente = ?', [idPendente])
    return transferencia(ctx, dados)
  })
}

/**
 * Devolve o identificador estável de uma transferência: usa o que já veio no
 * `corpo` (replay de sincronização) ou gera um novo (no intervalo do dispositivo
 * quando há offset; caso contrário, máximo local + 1 — usados nos testes).
 */
function obterIdTransferencia(ctx: ContextoBD, corpo: Record<string, unknown>): number {
  const dado = Number(corpo.id_transferencia)
  if (Number.isInteger(dado) && dado > 0) return dado
  const viaOffset = ctx.proximoId('Movimento', 'id_transferencia')
  if (viaOffset > 0) return viaOffset
  const max = Number(
    ctx.consultar('SELECT COALESCE(MAX(id_transferencia), 0) AS m FROM Movimento')[0]?.m ?? 0,
  )
  return max + 1
}

/** Apaga as duas pernas de uma transferência, devolvendo o valor à origem. */
function anularPorIdTransferencia(ctx: ContextoBD, idTransferencia: number): boolean {
  const movimentos = ctx.consultar(
    'SELECT id_movimento, id_conta, valor FROM Movimento WHERE id_transferencia = ?',
    [idTransferencia],
  ) as { id_movimento: number; id_conta: number; valor: number }[]

  if (movimentos.length === 0) return false // já anulada (no-op)

  const credito = movimentos.find((m) => Number(m.valor) > 0)
  const debito = movimentos.find((m) => Number(m.valor) < 0)

  // Segurança: o destino (crédito) tem de ter saldo para devolver o valor — se já
  // houve saídas posteriores que consumiram parte, não é possível anular.
  if (credito) {
    const saldoDestino = Number(
      ctx.consultar('SELECT valor FROM Conta WHERE id_conta = ?', [credito.id_conta])[0]?.valor ?? 0,
    )
    if (saldoDestino < Number(credito.valor)) {
      throw erro(
        'Não é possível anular: o valor recebido já não está totalmente disponível (há saídas posteriores).',
      )
    }
  }

  // Remove o crédito primeiro (débito no destino) e depois o débito (crédito na origem).
  if (credito) ctx.executar('DELETE FROM Movimento WHERE id_movimento = ?', [credito.id_movimento])
  if (debito) ctx.executar('DELETE FROM Movimento WHERE id_movimento = ?', [debito.id_movimento])
  return true
}

/** Anula uma transferência a partir de um dos seus movimentos (ação do utilizador). */
export function anularTransferencia(
  ctx: ContextoBD,
  idMovimento: number,
): { ok: true; id_transferencia: number } {
  return ctx.transacao(() => {
    const mov = ctx.consultar('SELECT id_movimento, tipo_operacao, id_transferencia FROM Movimento WHERE id_movimento = ?', [
      idMovimento,
    ])[0] as { id_movimento: number; tipo_operacao: string; id_transferencia: number | null } | undefined

    if (!mov) throw erro('Movimento não encontrado.')
    if (mov.tipo_operacao !== 'Transferência' && mov.tipo_operacao !== 'Levantamento') {
      throw erro('Só as transferências podem ser anuladas.')
    }
    if (mov.id_transferencia == null) {
      throw erro('Esta transferência foi criada antes da atualização e não pode ser anulada automaticamente.')
    }

    anularPorIdTransferencia(ctx, mov.id_transferencia)
    return { ok: true, id_transferencia: mov.id_transferencia }
  })
}

/**
 * Anula uma transferência pelo seu ID estável (usado na sincronização, quando o
 * evento de anulação chega de outro dispositivo). Idempotente.
 */
export function anularTransferenciaPorId(ctx: ContextoBD, idTransferencia: number): void {
  ctx.transacao(() => {
    anularPorIdTransferencia(ctx, idTransferencia)
  })
}

export const ERRO_TRANSFERIR_ACOES_DESTINO = 'Escolhe uma conta de investimento de destino diferente da de origem.'
export const ERRO_TRANSFERIR_ACOES_NENHUMA = 'Escolhe pelo menos uma ação para transferir.'
export const ERRO_TRANSFERIR_ACOES_QUANTIDADE = 'A quantidade a transferir tem de ser maior que zero e não pode passar a que a conta tem.'
export const ERRO_TRANSFERIR_ACOES_ORIGEM = 'As ações a transferir têm de ser todas da mesma conta.'

/**
 * Transfere uma ou várias ações (posições) de uma conta de investimento para
 * outra. Cada item leva a quantidade a transferir: a posição inteira muda de
 * conta; uma parte reduz a posição de origem e cria uma igual no destino (mesmo
 * nome, tipo, indústria, ISIN e data de compra). Tudo numa só transação.
 * Os valores em dinheiro das contas (carteira, valor atual) não mudam.
 */
/** Sigla da moeda de uma conta ('' se não existir). */
function siglaConta(ctx: ContextoBD, idConta: number): string {
  const conta = ctx.consultar('SELECT sigla_da_moeda FROM Conta WHERE id_conta = ?', [idConta])[0]
  return conta ? String(conta.sigla_da_moeda) : ''
}

export function transferirAcoes(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
): { ok: true; transferidas: number } {
  const idDestino = Number(corpo.id_conta_destino)
  const itens = Array.isArray(corpo.itens) ? (corpo.itens as Record<string, unknown>[]) : []
  if (!itens.length) throw erro(ERRO_TRANSFERIR_ACOES_NENHUMA)

  type Posicao = {
    id_posicao: number
    id_conta: number
    tipo: string
    ticker: string
    nome: string | null
    isin: string | null
    industria: string | null
    quantidade: number
    data_compra: string | null
    preco_medio: number | null
    preco_venda_hoje: number | null
    preco_ultimo: number | null
    estrategia: string | null
    capitalizacao: string | null
    pais: string | null
    bolsa_nome: string | null
    bolsa_codigo: string | null
    sigla_da_moeda: string | null
    taxa_cambio: number | null
    atualizado_em: string | null
  }
  const posicoes = itens.map((item) => {
    const posicao = ctx.consultar('SELECT * FROM Posicao_Investimento WHERE id_posicao = ?', [
      Number(item.id_posicao),
    ])[0] as Posicao | undefined
    if (!posicao) throw erro('Ação não encontrada.')
    const quantidade = Number(item.quantidade)
    // Tolerância para casas decimais (quantidades fracionadas).
    if (!Number.isFinite(quantidade) || quantidade <= 0 || quantidade > posicao.quantidade + 1e-9) {
      throw erro(ERRO_TRANSFERIR_ACOES_QUANTIDADE)
    }
    return { posicao, quantidade: Math.min(quantidade, posicao.quantidade) }
  })

  const idOrigem = posicoes[0]!.posicao.id_conta
  if (posicoes.some((p) => p.posicao.id_conta !== idOrigem)) throw erro(ERRO_TRANSFERIR_ACOES_ORIGEM)
  if (new Set(posicoes.map((p) => p.posicao.id_posicao)).size !== posicoes.length) {
    throw erro(ERRO_TRANSFERIR_ACOES_NENHUMA)
  }
  const destino = Number.isInteger(idDestino)
    ? (ctx.consultar('SELECT tipo_de_conta, subtipo_de_conta FROM Conta WHERE id_conta = ?', [idDestino])[0] as
        | { tipo_de_conta: string; subtipo_de_conta: string | null }
        | undefined)
    : undefined
  const destinoInvestimento =
    !!destino &&
    (destino.tipo_de_conta === 'Investimento' ||
      (destino.tipo_de_conta === 'Poupança' && destino.subtipo_de_conta === 'Poupança Investimento'))
  if (!destinoInvestimento || idDestino === idOrigem) throw erro(ERRO_TRANSFERIR_ACOES_DESTINO)

  // Moeda do ativo: fica a mesma. A taxa de câmbio é para a moeda da conta: mantém-se
  // se a conta de destino tiver a mesma moeda da origem e deixa de fazer falta se o
  // destino estiver na moeda do ativo (noutra moeda, o utilizador edita a taxa).
  const siglaOrigem = siglaConta(ctx, idOrigem)
  const siglaDestino = siglaConta(ctx, idDestino)
  const moedaNoDestino = (posicao: Posicao) => {
    const sigla = posicao.sigla_da_moeda || siglaOrigem
    const taxa = sigla === siglaDestino ? null : siglaDestino === siglaOrigem ? posicao.taxa_cambio : null
    return { sigla_da_moeda: sigla, taxa_cambio: taxa }
  }

  return ctx.transacao(() => {
    for (const { posicao, quantidade } of posicoes) {
      const resto = posicao.quantidade - quantidade
      const moeda = moedaNoDestino(posicao)
      if (resto <= 1e-9) {
        ctx.executar(
          'UPDATE Posicao_Investimento SET id_conta = ?, sigla_da_moeda = ?, taxa_cambio = ? WHERE id_posicao = ?',
          [idDestino, moeda.sigla_da_moeda, moeda.taxa_cambio, posicao.id_posicao],
        )
        continue
      }
      ctx.executar('UPDATE Posicao_Investimento SET quantidade = ? WHERE id_posicao = ?', [resto, posicao.id_posicao])
      const nova = criarRecurso(ctx, configRecurso('posicoes-investimento'), {
        id_conta: idDestino,
        tipo: posicao.tipo,
        ticker: posicao.ticker,
        nome: posicao.nome,
        isin: posicao.isin,
        industria: posicao.industria,
        quantidade,
        data_compra: posicao.data_compra,
        preco_medio: posicao.preco_medio,
        preco_venda_hoje: posicao.preco_venda_hoje,
        preco_ultimo: posicao.preco_ultimo,
        estrategia: posicao.estrategia,
        capitalizacao: posicao.capitalizacao,
        pais: posicao.pais,
        bolsa_nome: posicao.bolsa_nome,
        bolsa_codigo: posicao.bolsa_codigo,
        ...moeda,
      })
      // Transferir não atualiza os dados da ação: a parte transferida leva a mesma data.
      ctx.executar('UPDATE Posicao_Investimento SET atualizado_em = ? WHERE id_posicao = ?', [
        posicao.atualizado_em,
        nova.id_posicao as number,
      ])
    }
    return { ok: true as const, transferidas: posicoes.length }
  })
}
