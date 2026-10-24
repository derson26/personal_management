/**
 * POST /api/investir -> investir em ações numa conta de investimento.
 *
 * Decrementa o valor líquido (saldo) através de um movimento (débito) que fica
 * registado no extrato bancário, e incrementa o valor investido. O movimento é
 * marcado com `origem_investimento = 1` para que, ao ser apagado, o trigger
 * `trg_movimento_investimento_reverter` reverta também o `valor_investido`.
 *
 * Valores em cêntimos; `data` em AAAA-MM-DD (opcional, assume o dia de hoje).
 */
export default defineEventHandler(async (event) => {
  const corpo = (await readBody<Record<string, unknown>>(event)) ?? {}
  const idConta = Number(corpo.id_conta)
  const valor = Math.round(Number(corpo.valor))
  const data =
    typeof corpo.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(corpo.data)
      ? corpo.data
      : new Date().toISOString().slice(0, 10)

  if (!Number.isInteger(idConta)) {
    throw createError({ statusCode: 400, statusMessage: 'Conta inválida.' })
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'O valor tem de ser maior que zero.' })
  }

  const db = useDatabase()
  const conta = db
    .prepare(
      "SELECT valor FROM Conta WHERE id_conta = ? AND (tipo_de_conta = 'Investimento' OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))",
    )
    .get(idConta) as { valor: number } | undefined

  if (!conta) {
    throw createError({ statusCode: 400, statusMessage: 'Conta de investimento não encontrada.' })
  }
  if (conta.valor < valor) {
    throw createError({ statusCode: 400, statusMessage: 'Valor líquido insuficiente.' })
  }

  const config = configRecurso('movimentos')

  // Transação atómica: cria o movimento (o trigger debita o saldo líquido) e
  // incrementa o valor investido.
  db.transaction(() => {
    criarRecurso(config, {
      id_conta: idConta,
      tipo_operacao: 'Outro',
      data,
      descricao: 'Investimento na carteira',
      valor: -valor,
      origem_investimento: 1,
    })

    db.prepare('UPDATE Conta SET valor_investido = valor_investido + ? WHERE id_conta = ?').run(
      valor,
      idConta,
    )
  })()

  return { ok: true }
})
