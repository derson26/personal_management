/**
 * Migrações de schema do SQLite local (sql.js).
 *
 * O `SCHEMA_SQL` usa `CREATE TABLE IF NOT EXISTS`, por isso NÃO altera tabelas já
 * existentes; estas migrações aplicam as alterações a bases antigas (produção).
 * Extraídas do worker para serem testáveis em Node.
 */
import type { Database } from 'sql.js'

/**
 * Migração do `Movimento`: adiciona `id_conta_contraparte`, `id_transferencia` e
 * o tipo de operação "Acerto". Como o SQLite não permite alterar a CHECK do
 * `tipo_operacao`, a tabela é reconstruída (rename → create → copy → drop), com
 * os triggers removidos antes da cópia para não reaplicar os saldos, e recriados
 * a seguir (o `SCHEMA_SQL` é idempotente e volta a criá-los).
 */
export function migrarMovimento(db: Database, schemaSql: string): void {
  const info = db.exec("PRAGMA table_info('Movimento')")
  const nomes = (info[0]?.values ?? []).map((linha) => String(linha[1]))
  if (nomes.includes('id_conta_contraparte')) return // já migrado

  db.run(`
    DROP TRIGGER IF EXISTS trg_movimento_aplicar;
    DROP TRIGGER IF EXISTS trg_movimento_reverter;
    DROP TRIGGER IF EXISTS trg_movimento_reajustar;
    DROP TRIGGER IF EXISTS trg_movimento_investimento_reverter;
  `)

  db.run(`
    ALTER TABLE Movimento RENAME TO Movimento_antigo;
    CREATE TABLE Movimento (
      id_movimento INTEGER PRIMARY KEY AUTOINCREMENT,
      id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
      tipo_operacao TEXT NOT NULL CHECK (tipo_operacao IN (
        'Transferência', 'Depósito', 'Levantamento', 'Pagamento',
        'Débito Direto', 'Juros', 'Comissão', 'Acerto', 'Outro'
      )),
      data TEXT NOT NULL CHECK (
        length(data) = 10
        AND data GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      ),
      descricao TEXT NOT NULL DEFAULT '',
      valor INTEGER NOT NULL CHECK (valor != 0),
      saldo_apos INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL DEFAULT (datetime('now')),
      origem TEXT CHECK (origem IS NULL OR origem IN ('Gasto', 'Rendimento')),
      origem_id INTEGER,
      origem_investimento INTEGER NOT NULL DEFAULT 0,
      id_conta_contraparte INTEGER,
      id_transferencia INTEGER
    );
    INSERT INTO Movimento (
      id_movimento, id_conta, tipo_operacao, data, descricao, valor,
      saldo_apos, criado_em, origem, origem_id, origem_investimento
    )
    SELECT
      id_movimento, id_conta, tipo_operacao, data, descricao, valor,
      saldo_apos, criado_em, origem, origem_id, origem_investimento
    FROM Movimento_antigo;
    DROP TABLE Movimento_antigo;
  `)

  // Recria triggers + índices (perdidos com o DROP) — o SCHEMA_SQL é idempotente.
  db.run(schemaSql)
}

/**
 * Migração do trigger "Saldo insuficiente": o tipo "Acerto" (correção manual) não
 * pode ser barrado por saldo, senão a sincronização fica presa quando os saldos
 * entre dispositivos estão desalinhados. Reaplica o `SCHEMA_SQL` (idempotente)
 * para recriar os triggers `trg_movimento_aplicar`/`trg_movimento_reajustar`.
 */
export function migrarTriggerAcerto(db: Database, schemaSql: string): void {
  const res = db.exec(
    "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_movimento_aplicar'",
  )
  const sql = String(res[0]?.values?.[0]?.[0] ?? '')
  if (sql.includes("'Acerto'")) return // já migrado

  db.run(`
    DROP TRIGGER IF EXISTS trg_movimento_aplicar;
    DROP TRIGGER IF EXISTS trg_movimento_reajustar;
  `)
  db.run(schemaSql)
}

/** Migração: garante que a tabela de eventos existe em bases de dados antigas. */
export function garantirSchemaSync(db: Database, schemaSql: string): void {
  migrarMovimento(db, schemaSql)
  migrarTriggerAcerto(db, schemaSql)

  db.run(`
    CREATE TABLE IF NOT EXISTS Evento (
      id_evento INTEGER PRIMARY KEY,
      tipo TEXT NOT NULL CHECK (tipo IN ('criar', 'atualizar', 'remover', 'investir', 'resgatar', 'transferencia')),
      recurso TEXT NOT NULL,
      chave TEXT,
      dados TEXT NOT NULL DEFAULT '{}',
      criado_em TEXT NOT NULL DEFAULT (datetime('now')),
      relogio INTEGER NOT NULL DEFAULT 0
    )
  `)
  // Migração: adiciona a coluna `relogio` (relógio lógico) a bases antigas que
  // ainda não a têm (criadas antes da ordenação determinística da fusão).
  const colunas = db.exec("PRAGMA table_info('Evento')")
  const temRelogio = (colunas[0]?.values ?? []).some((linha) => linha[1] === 'relogio')
  if (!temRelogio) db.run('ALTER TABLE Evento ADD COLUMN relogio INTEGER NOT NULL DEFAULT 0')
  // Migração: os movimentos derivados de Gasto/Rendimento passam a usar
  // `id_movimento` negativo (par para Gasto, ímpar para Rendimento) para não
  // colidirem com os IDs positivos dos movimentos sincronizados. Recria os
  // triggers (bases antigas tinham a versão sem id explícito).
  db.run(`
    DROP TRIGGER IF EXISTS trg_gasto_criar_movimento;
    DROP TRIGGER IF EXISTS trg_rendimento_criar_movimento;
    CREATE TRIGGER trg_gasto_criar_movimento AFTER INSERT ON Gasto
    BEGIN
      INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor, origem, origem_id)
      VALUES (
        -NEW.id_gasto * 2,
        NEW.id_conta,
        'Pagamento',
        COALESCE(NEW.data, substr(NEW.mes_ano, 4, 4) || '-' || substr(NEW.mes_ano, 1, 2) || '-01'),
        NEW.descricao,
        -NEW.valor,
        'Gasto',
        NEW.id_gasto
      );
    END;
    CREATE TRIGGER trg_rendimento_criar_movimento AFTER INSERT ON Rendimento
    BEGIN
      INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor, origem, origem_id)
      VALUES (
        -(NEW.id_rendimento * 2 + 1),
        NEW.id_conta,
        'Depósito',
        COALESCE(NEW.data, substr(NEW.mes_ano, 4, 4) || '-' || substr(NEW.mes_ano, 1, 2) || '-01'),
        NEW.descricao,
        NEW.valor,
        'Rendimento',
        NEW.id_rendimento
      );
    END;
  `)
  // Migração: remove o trigger que impedia criar planos com data anterior — a
  // regra passou a ser do frontend (planos/inserir.vue), porque na sincronização
  // ele bloqueava a fusão de planos de meses diferentes entre dispositivos.
  db.run('DROP TRIGGER IF EXISTS trg_plano_nao_anterior;')
}
