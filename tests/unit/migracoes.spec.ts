import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import {
  garantirSchemaSync,
  migrarDesafioDataInicio,
  migrarEstrategiaPosicao,
  migrarMoedaPosicao,
  migrarCapitalizacaoPosicao,
  migrarBolsaPosicao,
  migrarAtualizacaoPosicao,
  migrarUltimoPrecoPosicao,
  migrarInseridoPor,
  migrarMovimento,
  migrarTriggerAcerto,
} from '../../app/db/migracoes'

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

/**
 * Base antiga REALISTA: o schema completo (com Gasto/Rendimento e os triggers
 * que mexem no Movimento), mas com o Movimento ainda sem `id_conta_contraparte`,
 * `id_transferencia` e o tipo "Acerto".
 */
function schemaAntigoCompleto(): string {
  const antigo = SCHEMA_SQL.replace("'Comissão', 'Acerto', 'Outro'", "'Comissão', 'Outro'").replace(
    /,\s*--[^\n]*\n\s*--[^\n]*\n\s*id_conta_contraparte INTEGER,\s*--[^\n]*\n\s*--[^\n]*\n\s*id_transferencia INTEGER/,
    '',
  )
  expect(antigo).not.toContain('id_transferencia INTEGER')
  return antigo
}

/** A migração antiga (com bug): renomeava o Movimento, partindo os triggers de outras tabelas. */
function migracaoAntigaComBug(db: InstanceType<SqlJsStatic['Database']>): void {
  db.run(`
    DROP TRIGGER IF EXISTS trg_movimento_aplicar;
    DROP TRIGGER IF EXISTS trg_movimento_reverter;
    DROP TRIGGER IF EXISTS trg_movimento_reajustar;
    DROP TRIGGER IF EXISTS trg_movimento_investimento_reverter;
    ALTER TABLE Movimento RENAME TO Movimento_antigo;
  `)
  db.run(SCHEMA_SQL.match(/CREATE TABLE IF NOT EXISTS Movimento \([\s\S]*?\n\);/)![0])
  db.run(`
    INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor, saldo_apos, criado_em, origem, origem_id, origem_investimento)
    SELECT id_movimento, id_conta, tipo_operacao, data, descricao, valor, saldo_apos, criado_em, origem, origem_id, origem_investimento FROM Movimento_antigo;
    DROP TABLE Movimento_antigo;
  `)
  db.run(SCHEMA_SQL)
}

function triggersPartidos(db: InstanceType<SqlJsStatic['Database']>): unknown[] {
  return db.exec("SELECT name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%Movimento_antigo%'")[0]?.values ?? []
}

/** Cria dados e faz o que o "zerar contas" faz (apaga tudo e zera os saldos). */
function zerar(db: InstanceType<SqlJsStatic['Database']>): void {
  db.run("INSERT OR IGNORE INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('10-2026', 'Euro', 'EUR')")
  db.run(
    "INSERT OR IGNORE INTO Gasto (id_gasto, mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao) VALUES (1, '10-2026', 1, 'Euro', 'EUR', 'Lazer', 'Outros', 500, 'Café')",
  )
  db.run('UPDATE Gasto SET valor = 700 WHERE id_gasto = 1')
  db.run('DELETE FROM Gasto')
  db.run('DELETE FROM Rendimento')
  db.run('DELETE FROM Plano')
  db.run('DELETE FROM Movimento')
  db.run('UPDATE Conta SET valor = 0, valor_investido = 0, valor_atual = 0')
}

describe('migração do Movimento numa base completa (triggers de Gasto/Rendimento)', () => {
  it('não deixa triggers a apontar para uma tabela inexistente', async () => {
    SQL ??= await initSqlJs()
    const db = new SQL.Database()
    db.run(schemaAntigoCompleto())
    db.run("INSERT INTO Conta (id_conta, moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES (1, 'Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Conta')")

    garantirSchemaSync(db, SCHEMA_SQL)

    expect(triggersPartidos(db)).toEqual([])
    // Fica com os mesmos triggers que uma base criada de raiz.
    const nova = new SQL.Database()
    nova.run(SCHEMA_SQL)
    garantirSchemaSync(nova, SCHEMA_SQL)
    const nomes = (d: InstanceType<SqlJsStatic['Database']>) =>
      (d.exec("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")[0]?.values ?? []).map((l) => l[0])
    expect(nomes(db)).toEqual(nomes(nova))

    expect(() => zerar(db)).not.toThrow()
    expect(db.exec('SELECT valor FROM Conta')[0]!.values[0]![0]).toBe(0)
  })

  it('repara uma base já partida pela migração antiga ("no such table: main.Movimento_antigo")', async () => {
    SQL ??= await initSqlJs()
    const db = new SQL.Database()
    db.run(schemaAntigoCompleto())
    db.run("INSERT INTO Conta (id_conta, moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES (1, 'Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Conta')")
    migracaoAntigaComBug(db)

    // Reproduz o erro reportado.
    expect(triggersPartidos(db).length).toBeGreaterThan(0)
    expect(() => zerar(db)).toThrow(/Movimento_antigo/)

    // Ao abrir a base, a reparação recria os triggers.
    garantirSchemaSync(db, SCHEMA_SQL)
    expect(triggersPartidos(db)).toEqual([])
    expect(() => zerar(db)).not.toThrow()

    // Os triggers voltam a funcionar: apagar um gasto apaga o movimento dele.
    db.run("INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Euro', 'EUR')")
    db.run("UPDATE Conta SET valor = 1000")
    db.run(
      "INSERT INTO Gasto (id_gasto, mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao) VALUES (2, '11-2026', 1, 'Euro', 'EUR', 'Lazer', 'Outros', 300, 'Jantar')",
    )
    expect(db.exec('SELECT COUNT(*) FROM Movimento')[0]!.values[0]![0]).toBe(1)
    db.run('DELETE FROM Gasto WHERE id_gasto = 2')
    expect(db.exec('SELECT COUNT(*) FROM Movimento')[0]!.values[0]![0]).toBe(0)
    expect(db.exec('SELECT valor FROM Conta')[0]!.values[0]![0]).toBe(1000)
  })
})

describe('migração do Desafio (data de início)', () => {
  it('acrescenta data_inicio com a data de criação dos desafios antigos', async () => {
    const SQLjs = await initSqlJs()
    const db = new SQLjs.Database()
    db.run(`
      CREATE TABLE Desafio (
        id_desafio INTEGER PRIMARY KEY AUTOINCREMENT,
        moeda TEXT NOT NULL,
        sigla_da_moeda TEXT NOT NULL,
        percentagem REAL NOT NULL,
        data_fim TEXT NOT NULL,
        valor_base INTEGER NOT NULL DEFAULT 0,
        duracao INTEGER NOT NULL DEFAULT 0,
        valor_retorno INTEGER NOT NULL DEFAULT 0,
        total_vencimento INTEGER NOT NULL DEFAULT 0,
        criado_em TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO Desafio (moeda, sigla_da_moeda, percentagem, data_fim, criado_em)
      VALUES ('Euro', 'EUR', 10, '2028-01-01', '2026-03-15 10:00:00');
    `)
    migrarDesafioDataInicio(db)
    migrarDesafioDataInicio(db) // idempotente
    expect(db.exec('SELECT data_inicio FROM Desafio')[0]!.values[0]![0]).toBe('2026-03-15')
  })

  it('migrarInseridoPor acrescenta inserido_por e inserido_em a Gasto e Rendimento (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Gasto (id_gasto INTEGER PRIMARY KEY, descricao TEXT NOT NULL);
      CREATE TABLE Rendimento (id_rendimento INTEGER PRIMARY KEY, descricao TEXT NOT NULL);
      INSERT INTO Gasto (descricao) VALUES ('Antigo');
    `)
    migrarInseridoPor(db)
    migrarInseridoPor(db) // idempotente
    expect(db.exec('SELECT inserido_por FROM Gasto')[0]!.values[0]![0]).toBeNull()
    const cols = db.exec("PRAGMA table_info('Rendimento')")[0]!.values.map((l) => l[1])
    expect(cols).toContain('inserido_por')
    expect(cols).toContain('inserido_em')
    expect(db.exec('SELECT inserido_em FROM Gasto')[0]!.values[0]![0]).toBeNull()
  })

  it('migrarEstrategiaPosicao acrescenta preço médio, PAQVH e estratégia às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarEstrategiaPosicao(db)
    migrarEstrategiaPosicao(db) // idempotente
    expect(db.exec('SELECT preco_medio, preco_venda_hoje, estrategia FROM Posicao_Investimento')[0]!.values[0]).toEqual([
      null,
      null,
      null,
    ])
    db.run("UPDATE Posicao_Investimento SET preco_medio = 1050, preco_venda_hoje = 1200, estrategia = 'Acumular'")
    expect(() => db.run("UPDATE Posicao_Investimento SET estrategia = 'Vender'")).toThrow()
    expect(() => db.run('UPDATE Posicao_Investimento SET preco_medio = -1')).toThrow()
  })

  it('migrarMoedaPosicao acrescenta a moeda e a taxa de câmbio às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarMoedaPosicao(db)
    migrarMoedaPosicao(db) // idempotente
    expect(db.exec('SELECT sigla_da_moeda, taxa_cambio FROM Posicao_Investimento')[0]!.values[0]).toEqual([null, null])
    db.run("UPDATE Posicao_Investimento SET sigla_da_moeda = 'USD', taxa_cambio = 0.92")
    expect(() => db.run('UPDATE Posicao_Investimento SET taxa_cambio = 0')).toThrow()
  })

  it('migrarCapitalizacaoPosicao acrescenta a capitalização às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarCapitalizacaoPosicao(db)
    migrarCapitalizacaoPosicao(db) // idempotente
    expect(db.exec('SELECT capitalizacao FROM Posicao_Investimento')[0]!.values[0]).toEqual([null])
    db.run("UPDATE Posicao_Investimento SET capitalizacao = 'Mega Cap'")
    expect(() => db.run("UPDATE Posicao_Investimento SET capitalizacao = 'Giga Cap'")).toThrow()
  })

  it('migrarBolsaPosicao acrescenta o país e a bolsa (nome e código) às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarBolsaPosicao(db)
    migrarBolsaPosicao(db) // idempotente
    expect(db.exec('SELECT pais, bolsa_nome, bolsa_codigo FROM Posicao_Investimento')[0]!.values[0]).toEqual([null, null, null])
    db.run("UPDATE Posicao_Investimento SET pais = 'Estados Unidos', bolsa_nome = 'NASDAQ', bolsa_codigo = 'XNAS'")
    expect(db.exec('SELECT pais, bolsa_nome, bolsa_codigo FROM Posicao_Investimento')[0]!.values[0]).toEqual(['Estados Unidos', 'NASDAQ', 'XNAS'])
  })

  it('migrarUltimoPrecoPosicao acrescenta o último preço às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarUltimoPrecoPosicao(db)
    migrarUltimoPrecoPosicao(db) // idempotente
    expect(db.exec('SELECT preco_ultimo FROM Posicao_Investimento')[0]!.values[0]).toEqual([null])
    db.run('UPDATE Posicao_Investimento SET preco_ultimo = 1234')
    expect(() => db.run('UPDATE Posicao_Investimento SET preco_ultimo = -1')).toThrow()
  })

  it('migrarAtualizacaoPosicao acrescenta a última atualização às ações (idempotente)', () => {
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Posicao_Investimento (id_posicao INTEGER PRIMARY KEY, ticker TEXT NOT NULL);
      INSERT INTO Posicao_Investimento (ticker) VALUES ('Antiga');
    `)
    migrarAtualizacaoPosicao(db)
    migrarAtualizacaoPosicao(db) // idempotente
    expect(db.exec('SELECT atualizado_em FROM Posicao_Investimento')[0]!.values[0]).toEqual([null])
  })
})
