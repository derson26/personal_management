/**
 * POST /api/transferencia -> transfere dinheiro entre duas contas.
 * Cria dois movimentos de forma atómica: um débito na conta de origem e um
 * crédito na conta de destino (ambos `tipo_operacao = 'Transferência'`).
 *
 * Se existir taxa de transferência (> 0), regista-a também como um Gasto
 * (tipo Necessidade, subtipo "Financeiros / Obrigações") debitado à conta de
 * origem, depois de verificar que há orçamento disponível no plano
 * (Necessidade) para a suportar. A transferência em si não mexe no plano
 * (património mantém-se), mas a taxa é uma despesa real.
 *
 * Valores em cêntimos; `data` em AAAA-MM-DD.
 */

/** Saldo disponível em "Necessidade" num dado plano (em cêntimos). */
function saldoDisponivelNecessidade(mesAno: string): number {
  const db = useDatabase()

  const perc = db
    .prepare(
      'SELECT percentagem_necessidade, reforco_necessidade FROM Percentagem_Plano WHERE mes_ano = ? ORDER BY id_percentagem_plano DESC LIMIT 1',
    )
    .get(mesAno) as { percentagem_necessidade: number; reforco_necessidade: number } | undefined
  if (!perc) return 0

  const rendimento = (
    db
      .prepare('SELECT COALESCE(SUM(valor), 0) AS total FROM Rendimento WHERE mes_ano = ?')
      .get(mesAno) as { total: number }
  ).total

  const gastoNecessidade = (
    db
      .prepare(
        "SELECT COALESCE(SUM(valor), 0) AS total FROM Gasto WHERE mes_ano = ? AND tipo_de_gasto = 'Necessidade'",
      )
      .get(mesAno) as { total: number }
  ).total

  const base = Math.round(perc.percentagem_necessidade * rendimento)
  return base + perc.reforco_necessidade - gastoNecessidade
}

export default defineEventHandler(async (event) => {
  const corpo = (await readBody<Record<string, unknown>>(event)) ?? {}
  const config = configRecurso('movimentos')

  const idOrigem = Number(corpo.id_conta_origem)
  const idDestino = Number(corpo.id_conta_destino)
  const valor = Math.round(Number(corpo.valor))
  const taxa = Math.round(Number(corpo.taxa ?? 0))
  const data = typeof corpo.data === 'string' ? corpo.data : ''
  const descricao = typeof corpo.descricao === 'string' ? corpo.descricao.trim() : ''

  if (!Number.isInteger(idOrigem) || !Number.isInteger(idDestino)) {
    throw createError({ statusCode: 400, statusMessage: 'Escolhe as contas de origem e destino.' })
  }
  if (idOrigem === idDestino) {
    throw createError({ statusCode: 400, statusMessage: 'A conta de origem e a de destino têm de ser diferentes.' })
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'O valor tem de ser maior que zero.' })
  }
  if (!Number.isFinite(taxa) || taxa < 0) {
    throw createError({ statusCode: 400, statusMessage: 'A taxa de transferência não pode ser negativa.' })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    throw createError({ statusCode: 400, statusMessage: 'Indica a data da transferência.' })
  }

  const db = useDatabase()
  const contas = db
    .prepare(
      'SELECT id_conta, nome, tipo_de_conta, id_conta_mae, moeda, sigla_da_moeda FROM Conta WHERE id_conta IN (?, ?)',
    )
    .all(idOrigem, idDestino) as {
      id_conta: number
      nome: string
      tipo_de_conta: string
      id_conta_mae: number | null
      moeda: string
      sigla_da_moeda: string
    }[]
  const origem = contas.find((c) => c.id_conta === idOrigem)
  const destino = contas.find((c) => c.id_conta === idDestino)

  if (!origem || !destino) {
    throw createError({ statusCode: 400, statusMessage: 'Uma das contas indicadas não existe.' })
  }

  // Contas de Refeição só aceitam gastos e depósitos (nunca transferências).
  if (origem.tipo_de_conta === 'Refeição' || destino.tipo_de_conta === 'Refeição') {
    throw createError({
      statusCode: 400,
      statusMessage: 'As contas de Refeição só permitem gastos e depósitos, não transferências.',
    })
  }

  // Uma Poupança só pode transferir para a sua conta à Ordem associada (conta mãe).
  if (origem.tipo_de_conta === 'Poupança' && destino.id_conta !== origem.id_conta_mae) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Uma conta Poupança só pode transferir para a sua conta à Ordem associada.',
    })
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
    throw createError({
      statusCode: 400,
      statusMessage:
        'Uma conta à Ordem só pode transferir para outras contas à Ordem, para uma corretora ou para as contas Poupança/investimento ligadas a ela.',
    })
  }

  // Taxa de transferência: valida o orçamento do plano (Necessidade) antes de registar.
  let mesAnoTaxa = ''
  if (taxa > 0) {
    mesAnoTaxa = data.slice(5, 7) + '-' + data.slice(0, 4)
    const plano = db.prepare('SELECT mes_ano FROM Plano WHERE mes_ano = ?').get(mesAnoTaxa)
    if (!plano) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Não existe um plano para o mês da transferência. Cria o plano antes de aplicar taxa.',
      })
    }
    if (taxa > saldoDisponivelNecessidade(mesAnoTaxa)) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Orçamento de Necessidade insuficiente para a taxa de transferência.',
      })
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
  // Se a origem não tiver saldo para o débito, ou se a taxa falhar, tudo é revertido.
  const resultado = db.transaction(() => {
    const resOrigem = criarRecurso(config, movimentoOrigem)
    const resDestino = criarRecurso(config, movimentoDestino)
    let gasto = null
    if (taxa > 0) {
      gasto = criarRecurso(configGastos, {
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
  })()

  return { ok: true, ...resultado }
})
