import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { garantirSchemaSync, migrarPlanoMoeda } from '../../app/db/migracoes'

/** Schema de antes de «um plano por mês e por moeda» (v0.23). */
const SCHEMA_ANTIGO = readFileSync(new URL('./fixtures/schema-v0.23.sql', import.meta.url), 'utf8')

async function baseAntiga() {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_ANTIGO)
  db.run(`
    INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome)
      VALUES ('Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Ordem');
    INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda, estado) VALUES ('10-2026', 'Euro', 'EUR', 'Anterior');
    INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Euro', 'EUR');
    INSERT INTO Percentagem_Plano (mes_ano, percentagem_lazer, percentagem_poupanca, percentagem_necessidade)
      VALUES ('11-2026', 30, 20, 50);
    INSERT INTO Rendimento (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_rendimento, valor, descricao)
      VALUES ('11-2026', 1, 'Euro', 'EUR', 'Salario', 5000, 'Salário');
    INSERT INTO Gasto (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao)
      VALUES ('11-2026', 1, 'Euro', 'EUR', 'Lazer', 'Outros', 1000, 'Jantar');
  `)
  return db
}

const valor = (db: Awaited<ReturnType<typeof baseAntiga>>, sql: string) => db.exec(sql)[0]?.values ?? []

describe('migração: um plano por mês e por moeda', () => {
  it('preserva os dados, dá a moeda às percentagens e passa a aceitar outro plano no mesmo mês', async () => {
    const db = await baseAntiga()
    expect(garantirSchemaSync(db, SCHEMA_SQL)).toBe(true) // há dados a gravar
    db.run('PRAGMA foreign_keys = ON')

    expect(valor(db, 'SELECT id_plano, estado FROM Plano ORDER BY id_plano')).toEqual([
      ['10-2026|EUR', 'Anterior'],
      ['11-2026|EUR', 'Ativo'],
    ])
    expect(valor(db, 'SELECT mes_ano, sigla_da_moeda, percentagem_lazer FROM Percentagem_Plano')).toEqual([
      ['11-2026', 'EUR', 0.3],
    ])
    // Saldo: 1000 € + 50 € − 10 €; movimentos mantidos.
    expect(valor(db, 'SELECT valor FROM Conta')).toEqual([[104000]])
    expect(valor(db, 'SELECT COUNT(*) FROM Movimento')).toEqual([[2]])

    // Os triggers continuam a funcionar (o gasto novo debita a conta).
    db.run(`INSERT INTO Gasto (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao)
            VALUES ('11-2026', 1, 'Euro', 'EUR', 'Lazer', 'Outros', 500, 'Café')`)
    expect(valor(db, 'SELECT valor FROM Conta')).toEqual([[103500]])

    // Outro plano no mesmo mês, noutra moeda; o mesmo mês e moeda repetido é recusado.
    db.run("INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Dólar', 'USD')")
    expect(() => db.run("INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Euro', 'EUR')")).toThrow(
      /UNIQUE/,
    )

    expect(db.exec('PRAGMA foreign_key_check')).toEqual([])
    expect(valor(db, 'PRAGMA integrity_check')).toEqual([['ok']])
  })

  it('é idempotente e não toca numa base nova', async () => {
    const db = await baseAntiga()
    expect(migrarPlanoMoeda(db, SCHEMA_SQL)).toBe(true)
    expect(migrarPlanoMoeda(db, SCHEMA_SQL)).toBe(false)

    const SQL = await initSqlJs()
    const nova = new SQL.Database()
    nova.run(SCHEMA_SQL)
    expect(migrarPlanoMoeda(nova, SCHEMA_SQL)).toBe(false)
    expect(valor(nova, "SELECT name FROM sqlite_master WHERE name = 'idx_plano_id'")).toEqual([['idx_plano_id']])
  })
})

describe('migração: tipo de conta Carteira (carteira física / bolso)', () => {
  it('passa a aceitar contas Carteira numa base antiga, sem perder dados', async () => {
    const db = await baseAntiga()
    expect(() =>
      db.run("INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, nome) VALUES ('Euro', 'EUR', 'Carteira', 'x', 'Bolso')"),
    ).toThrow(/CHECK constraint/)

    garantirSchemaSync(db, SCHEMA_SQL)
    db.run('PRAGMA foreign_keys = ON')
    db.run("INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, nome) VALUES ('Euro', 'EUR', 'Carteira', 'x', 'Bolso')")

    expect(valor(db, 'SELECT tipo_de_conta FROM Conta ORDER BY id_conta')).toEqual([['Ordem'], ['Carteira']])
    expect(valor(db, 'PRAGMA integrity_check')).toEqual([['ok']])
    // Outros tipos continuam a ser recusados; a migração é idempotente.
    expect(() =>
      db.run("INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, nome) VALUES ('Euro', 'EUR', 'Xpto', 'x', 'X')"),
    ).toThrow(/CHECK constraint/)
    expect(() => garantirSchemaSync(db, SCHEMA_SQL)).not.toThrow()
  })
})
