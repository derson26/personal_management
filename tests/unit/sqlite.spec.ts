import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'

describe('SQLite WASM (sql.js) + schema', () => {
  it('aplica o schema e os triggers de saldo funcionam', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)

    // Tabelas criadas
    const tabelas = (
      db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0]
        .values as unknown[][]
    ).map((linha) => linha[0])
    expect(tabelas).toContain('Conta')
    expect(tabelas).toContain('Movimento')
    expect(tabelas).toContain('Desafio')

    // Conta à Ordem com 1000,00 €
    db.run(
      `INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome)
       VALUES ('Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Conta Teste')`,
    )
    db.run(`INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('10-2026', 'Euro', 'EUR')`)

    // Gasto de 500,00 € -> movimento (débito) e saldo
    db.run(
      `INSERT INTO Gasto (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao, data)
       VALUES ('10-2026', 1, 'Euro', 'EUR', 'Necessidade', 'Habitação', 50000, 'Renda', '2026-10-01')`,
    )
    expect(db.exec('SELECT valor FROM Conta WHERE id_conta = 1')[0].values[0][0]).toBe(50000)
    expect(db.exec('SELECT COUNT(*) AS n FROM Movimento')[0].values[0][0]).toBe(1)

    // Rendimento de 2000,00 € -> movimento (crédito)
    db.run(
      `INSERT INTO Rendimento (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_rendimento, valor, descricao, data)
       VALUES ('10-2026', 1, 'Euro', 'EUR', 'Salario', 200000, 'Salário', '2026-10-01')`,
    )
    expect(db.exec('SELECT valor FROM Conta WHERE id_conta = 1')[0].values[0][0]).toBe(250000)

    db.close()
  })

  it('converte percentagens de % para decimal', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    db.run(`INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('10-2026', 'Euro', 'EUR')`)

    db.run(
      `INSERT INTO Percentagem_Plano (mes_ano, sigla_da_moeda, percentagem_necessidade, percentagem_lazer, percentagem_poupanca)
       VALUES ('10-2026', 'EUR', 50, 30, 20)`,
    )
    expect(db.exec('SELECT percentagem_necessidade FROM Percentagem_Plano')[0].values[0][0]).toBe(0.5)
    expect(db.exec('SELECT percentagem_poupanca FROM Percentagem_Plano')[0].values[0][0]).toBe(0.2)

    db.close()
  })

  it('não permite dois desafios na mesma moeda', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)

    db.run(
      `INSERT INTO Desafio (moeda, sigla_da_moeda, percentagem, data_fim)
       VALUES ('Euro', 'EUR', 10, '2027-10-24')`,
    )

    expect(() => {
      db.run(
        `INSERT INTO Desafio (moeda, sigla_da_moeda, percentagem, data_fim)
         VALUES ('Euro', 'EUR', 12, '2027-12-24')`,
      )
    }).toThrow()

    db.close()
  })
})
