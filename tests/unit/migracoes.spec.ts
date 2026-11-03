import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { migrarMovimento, migrarTriggerAcerto } from '../../app/db/migracoes'

/**
 * Esquema ANTIGO do Movimento (antes de `id_conta_contraparte`, `id_transferencia`
 * e do tipo "Acerto") — simula a base de dados de um utilizador já em produção.
 */
const ESQUEMA_ANTIGO = `
CREATE TABLE Conta (
  id_conta INTEGER PRIMARY KEY AUTOINCREMENT,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_conta TEXT NOT NULL,
  subtipo_de_conta TEXT,
  iban_id TEXT NOT NULL,
  valor INTEGER NOT NULL DEFAULT 0,
  valor_investido INTEGER NOT NULL DEFAULT 0,
  valor_atual INTEGER NOT NULL DEFAULT 0,
  nome TEXT NOT NULL,
  id_conta_mae INTEGER
);
CREATE TABLE Movimento (
  id_movimento INTEGER PRIMARY KEY AUTOINCREMENT,
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  tipo_operacao TEXT NOT NULL CHECK (tipo_operacao IN (
    'Transferência', 'Depósito', 'Levantamento', 'Pagamento',
    'Débito Direto', 'Juros', 'Comissão', 'Outro'
  )),
  data TEXT NOT NULL CHECK (length(data) = 10),
  descricao TEXT NOT NULL DEFAULT '',
  valor INTEGER NOT NULL CHECK (valor != 0),
  saldo_apos INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  origem TEXT,
  origem_id INTEGER,
  origem_investimento INTEGER NOT NULL DEFAULT 0
);
`

let SQL: SqlJsStatic

describe('migração do Movimento (base antiga)', () => {
  it('preserva os dados e adiciona as colunas + o tipo "Acerto"', async () => {
    SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(ESQUEMA_ANTIGO)
    db.run("INSERT INTO Conta (id_conta, moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES (1, 'Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Conta')")
    db.run("INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor) VALUES (1, 1, 'Depósito', '2026-10-01', 'Depósito antigo', 10000)")

    migrarMovimento(db, SCHEMA_SQL)

    // Dados preservados.
    const mov = db.exec('SELECT id_movimento, tipo_operacao, valor FROM Movimento WHERE id_movimento = 1')
    expect(mov[0].values[0]).toEqual([1, 'Depósito', 10000])

    // Novas colunas presentes.
    const colunas = db.exec("PRAGMA table_info('Movimento')")[0].values.map((linha) => linha[1])
    expect(colunas).toContain('id_conta_contraparte')
    expect(colunas).toContain('id_transferencia')

    // O tipo "Acerto" é aceite (a CHECK foi atualizada) e os triggers foram
    // recriados (o saldo é aplicado).
    db.run("INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor) VALUES (2, 1, 'Acerto', '2026-10-01', 'Acerto', -2500)")
    const saldo = db.exec('SELECT valor FROM Conta WHERE id_conta = 1')
    expect(saldo[0].values[0][0]).toBe(97500)
  })

  it('é idempotente (não altera nada numa base já migrada)', async () => {
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    db.run("INSERT INTO Conta (id_conta, moeda, sigla_da_moeda, tipo_de_conta, iban_id, nome) VALUES (1, 'Euro', 'EUR', 'Ordem', 'PT50', 'Conta')")

    migrarMovimento(db, SCHEMA_SQL)
    migrarMovimento(db, SCHEMA_SQL)

    const colunas = db.exec("PRAGMA table_info('Movimento')")[0].values.map((linha) => linha[1])
    expect(colunas).toContain('id_conta_contraparte')
    expect(colunas).toContain('id_transferencia')
  })

  it('migrarTriggerAcerto reaplica o trigger para permitir "Acerto" sem saldo', async () => {
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    db.run("INSERT INTO Conta (id_conta, moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES (1, 'Euro', 'EUR', 'Ordem', 'PT50', 0, 'Conta')")

    // Simula o trigger ANTIGO (sem a isenção "Acerto").
    db.run(`
      DROP TRIGGER trg_movimento_aplicar;
      CREATE TRIGGER trg_movimento_aplicar AFTER INSERT ON Movimento
      BEGIN
        SELECT RAISE(ABORT, 'Saldo insuficiente')
        WHERE NEW.valor < 0 AND (SELECT valor FROM Conta WHERE id_conta = NEW.id_conta) < -NEW.valor;
        UPDATE Conta SET valor = valor + NEW.valor WHERE id_conta = NEW.id_conta;
      END;
    `)

    migrarTriggerAcerto(db, SCHEMA_SQL)

    // Agora o "Acerto" com saldo insuficiente é permitido (não barrado).
    db.run("INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor) VALUES (1, 1, 'Acerto', '2026-10-01', 'Acerto', -10000)")
    const saldo = db.exec('SELECT valor FROM Conta WHERE id_conta = 1')
    expect(saldo[0].values[0][0]).toBe(-10000)
  })
})
