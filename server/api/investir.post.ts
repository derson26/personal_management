/**
 * POST /api/investir -> investir em ações numa conta de investimento.
 * Decrementa o valor líquido (saldo) e incrementa o valor investido.
 * Valores em cêntimos.
 */
export default defineEventHandler(async (event) => {
  const corpo = (await readBody<Record<string, unknown>>(event)) ?? {}
  const idConta = Number(corpo.id_conta)
  const valor = Math.round(Number(corpo.valor))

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

  db.prepare(
    'UPDATE Conta SET valor = valor - ?, valor_investido = valor_investido + ? WHERE id_conta = ?',
  ).run(valor, valor, idConta)

  return { ok: true }
})
