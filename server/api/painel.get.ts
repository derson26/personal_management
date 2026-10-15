/**
 * GET /api/painel -> resumo para a página inicial.
 * Valores monetários em cêntimos; percentagens em decimal (0.10).
 */
type Agregado = { total: number }
type Linha = Record<string, unknown>

/** `mes_ano` é "MM-AAAA": ordenar pelo ano e só depois pelo mês. */
const ORDEM_MES = 'substr(mes_ano, 4, 4) DESC, substr(mes_ano, 1, 2) DESC'

export default defineEventHandler(() => {
  const db = useDatabase()

  const plano =
    (db.prepare(`SELECT * FROM Plano WHERE estado = 'Ativo' ORDER BY ${ORDEM_MES} LIMIT 1`).get() as
      | Linha
      | undefined) ?? null

  const planos = db.prepare(`SELECT * FROM Plano ORDER BY ${ORDEM_MES}`).all() as Linha[]
  const contas = db
    .prepare('SELECT * FROM Conta ORDER BY nome COLLATE NOCASE')
    .all() as Linha[]
  const saldoTotal = (
    db.prepare('SELECT COALESCE(SUM(valor), 0) AS total FROM Conta').get() as Agregado
  ).total

  let percentagens: Linha | null = null
  let gastos = 0
  let rendimentos = 0
  let porTipo: Linha[] = []
  let gastosDoMes: Linha[] = []
  let rendimentosDoMes: Linha[] = []

  if (plano) {
    const mesAno = String(plano.mes_ano)

    percentagens =
      (db
        .prepare(
          'SELECT * FROM Percentagem_Plano WHERE mes_ano = ? ORDER BY id_percentagem_plano DESC LIMIT 1',
        )
        .get(mesAno) as Linha | undefined) ?? null

    gastos = (
      db
        .prepare('SELECT COALESCE(SUM(valor), 0) AS total FROM Gasto WHERE mes_ano = ?')
        .get(mesAno) as Agregado
    ).total

    rendimentos = (
      db
        .prepare('SELECT COALESCE(SUM(valor), 0) AS total FROM Rendimento WHERE mes_ano = ?')
        .get(mesAno) as Agregado
    ).total

    porTipo = db
      .prepare(
        `SELECT tipo_de_gasto, COALESCE(SUM(valor), 0) AS total
           FROM Gasto WHERE mes_ano = ?
          GROUP BY tipo_de_gasto
          ORDER BY total DESC`,
      )
      .all(mesAno) as Linha[]

    gastosDoMes = db
      .prepare(
        `SELECT g.*, c.nome AS conta_nome
           FROM Gasto g
           LEFT JOIN Conta c ON c.id_conta = g.id_conta
          WHERE g.mes_ano = ?
          ORDER BY g.id_gasto DESC
          LIMIT 8`,
      )
      .all(mesAno) as Linha[]

    rendimentosDoMes = db
      .prepare(
        `SELECT r.*, c.nome AS conta_nome
           FROM Rendimento r
           LEFT JOIN Conta c ON c.id_conta = r.id_conta
          WHERE r.mes_ano = ?
          ORDER BY r.id_rendimento DESC
          LIMIT 8`,
      )
      .all(mesAno) as Linha[]
  }

  const desafios = db.prepare('SELECT * FROM Desafio ORDER BY id_desafio DESC').all() as Linha[]

  return {
    plano,
    percentagens,
    planos,
    contas,
    saldoTotal,
    gastos,
    rendimentos,
    porTipo,
    gastosDoMes,
    rendimentosDoMes,
    desafios,
  }
})
