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
