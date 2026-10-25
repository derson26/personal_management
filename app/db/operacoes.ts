/**
 * Operações financeiras de alto nível (investir, resgatar, transferência),
 * portadas dos endpoints `/api/*` do servidor para correrem no worker sobre o
 * `ContextoBD` (sql.js). As regras de negócio continuam nos triggers da BD.
 *
 * Valores monetários em cêntimos; datas em `AAAA-MM-DD`.
 */

import { configRecurso, criarRecurso, ErroRecurso, type ContextoBD, type Linha } from './repositorio'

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
function saldoDisponivelNecessidade(ctx: ContextoBD, mesAno: string): number {
  const perc = ctx.consultar(
    'SELECT percentagem_necessidade, reforco_necessidade FROM Percentagem_Plano WHERE mes_ano = ? ORDER BY id_percentagem_plano DESC LIMIT 1',
    [mesAno],
  )[0] as { percentagem_necessidade: number; reforco_necessidade: number } | undefined
  if (!perc) return 0

  const rendimento = (
    ctx.consultar('SELECT COALESCE(SUM(valor), 0) AS total FROM Rendimento WHERE mes_ano = ?', [
      mesAno,
    ])[0] as { total: number }
  ).total

  const gastoNecessidade = (
    ctx.consultar(
      "SELECT COALESCE(SUM(valor), 0) AS total FROM Gasto WHERE mes_ano = ? AND tipo_de_gasto = 'Necessidade'",
      [mesAno],
    )[0] as { total: number }
  ).total

  const base = Math.round(perc.percentagem_necessidade * rendimento)
  return base + perc.reforco_necessidade - gastoNecessidade
}

type ContaTransferencia = {
  id_conta: number
  nome: string
  tipo_de_conta: string
  id_conta_mae: number | null
  moeda: string
  sigla_da_moeda: string
}

/** Transfere dinheiro entre duas contas (dois movimentos atómicos + taxa opcional). */
export function transferencia(
  ctx: ContextoBD,
  corpo: Record<string, unknown>,
): { ok: true; origem: Linha; destino: Linha; gasto: Linha | null } {
  const config = configRecurso('movimentos')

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

  // Uma conta à Ordem só pode transferir para outras contas à Ordem, para uma
  // corretora (Investimento independente) ou para as Poupanças (incluindo
  // investimento) ligadas a ela (conta mãe).
  if (
    origem.tipo_de_conta === 'Ordem' &&
    destino.tipo_de_conta !== 'Ordem' &&
    destino.tipo_de_conta !== 'Investimento' &&
    destino.id_conta_mae !== origem.id_conta
  ) {
    throw erro(
      'Uma conta à Ordem só pode transferir para outras contas à Ordem, para uma corretora ou para as contas Poupança/investimento ligadas a ela.',
    )
  }

  // Taxa de transferência: valida o orçamento do plano (Necessidade) antes de registar.
  let mesAnoTaxa = ''
  if (taxa > 0) {
    mesAnoTaxa = data.slice(5, 7) + '-' + data.slice(0, 4)
    const plano = ctx.consultar('SELECT mes_ano FROM Plano WHERE mes_ano = ?', [mesAnoTaxa])[0]
    if (!plano) {
      throw erro('Não existe um plano para o mês da transferência. Cria o plano antes de aplicar taxa.')
    }
    if (taxa > saldoDisponivelNecessidade(ctx, mesAnoTaxa)) {
      throw erro('Orçamento de Necessidade insuficiente para a taxa de transferência.')
    }
  }

  const movimentoOrigem = {
    id_conta: idOrigem,
    tipo_operacao: 'Transferência',
    data,
    descricao: descricao || `Transferência para ${destino.nome}`,
    valor: -valor,
  }
  const movimentoDestino = {
    id_conta: idDestino,
    tipo_operacao: 'Transferência',
    data,
    descricao: descricao || `Transferência de ${origem.nome}`,
    valor,
  }

  const configGastos = configRecurso('gastos')

  // Transação atómica: transferência + (se aplicável) o gasto da taxa.
  const resultado = ctx.transacao(() => {
    const resOrigem = criarRecurso(ctx, config, movimentoOrigem)
    const resDestino = criarRecurso(ctx, config, movimentoDestino)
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

  return { ok: true, ...resultado }
}
