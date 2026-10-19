/**
 * POST /api/transferencia -> transfere dinheiro entre duas contas.
 * Cria dois movimentos de forma atómica: um débito na conta de origem e um
 * crédito na conta de destino (ambos `tipo_operacao = 'Transferência'`).
 * Valores em cêntimos; `data` em AAAA-MM-DD.
 */
export default defineEventHandler(async (event) => {
  const corpo = (await readBody<Record<string, unknown>>(event)) ?? {}
  const config = configRecurso('movimentos')

  const idOrigem = Number(corpo.id_conta_origem)
  const idDestino = Number(corpo.id_conta_destino)
  const valor = Math.round(Number(corpo.valor))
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    throw createError({ statusCode: 400, statusMessage: 'Indica a data da transferência.' })
  }

  const db = useDatabase()
  const contas = db
    .prepare('SELECT id_conta, nome, tipo_de_conta, id_conta_mae FROM Conta WHERE id_conta IN (?, ?)')
    .all(idOrigem, idDestino) as {
      id_conta: number
      nome: string
      tipo_de_conta: string
      id_conta_mae: number | null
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

  // Transação: se a origem não tiver saldo, o débito falha e tudo é revertido.
  const resultado = db.transaction(() => ({
    origem: criarRecurso(config, movimentoOrigem),
    destino: criarRecurso(config, movimentoDestino),
  }))()

  return { ok: true, ...resultado }
})
