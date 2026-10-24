/**
 * POST /api/resgatar -> resgata (total ou parcialmente) o valor investido de
 * uma conta de investimento.
 *
 * O montante resgatado é debitado ao `valor_atual` (que reflete a valorização ou
 * desvalorização do `valor_investido`) e creditado ao valor líquido da conta,
 * através de um movimento (livro-razão). O `valor_investido` é reduzido na mesma
 * proporção do valor resgatado, para manter a relação investido/atual coerente.
 *
 * Valores em cêntimos; `data` em AAAA-MM-DD.
 */
export default defineEventHandler(async (event) => {
  const corpo = (await readBody<Record<string, unknown>>(event)) ?? {}
  const idConta = Number(corpo.id_conta)
  const data = typeof corpo.data === 'string' ? corpo.data : ''
  const valor = Math.round(Number(corpo.valor))

  if (!Number.isInteger(idConta)) {
    throw createError({ statusCode: 400, statusMessage: 'Conta inválida.' })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    throw createError({ statusCode: 400, statusMessage: 'Indica a data do resgate.' })
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'O valor a resgatar tem de ser maior que zero.' })
  }

  const db = useDatabase()
  const conta = db
    .prepare(
      "SELECT nome, valor_investido, valor_atual FROM Conta WHERE id_conta = ? AND (tipo_de_conta = 'Investimento' OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))",
    )
    .get(idConta) as { nome: string; valor_investido: number; valor_atual: number } | undefined

  if (!conta) {
    throw createError({ statusCode: 400, statusMessage: 'Conta de investimento não encontrada.' })
  }

  if (conta.valor_atual <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Não há valor para resgatar. Atualiza primeiro o valor atual.',
    })
  }
  if (valor > conta.valor_atual) {
    throw createError({
      statusCode: 400,
      statusMessage: 'O valor a resgatar não pode exceder o valor atual.',
    })
  }

  // Reduz o valor investido na mesma proporção do valor resgatado.
  const investidoResgatado = Math.round((conta.valor_investido * valor) / conta.valor_atual)
  const novoInvestido = conta.valor_investido - investidoResgatado
  const novoAtual = conta.valor_atual - valor

  const config = configRecurso('movimentos')

  // Transação atómica: credita o valor resgatado (via movimento) e atualiza investido/atual.
  const movimento = db.transaction(() => {
    const criado = criarRecurso(config, {
      id_conta: idConta,
      tipo_operacao: 'Outro',
      data,
      descricao: 'Resgate de investimento',
      valor,
    })

    db.prepare('UPDATE Conta SET valor_investido = ?, valor_atual = ? WHERE id_conta = ?').run(
      novoInvestido,
      novoAtual,
      idConta,
    )

    return criado
  })()

  return { ok: true, resgatado: valor, movimento }
})
