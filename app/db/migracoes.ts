/**
 * Migrações de schema do SQLite local (sql.js).
 *
 * O `SCHEMA_SQL` usa `CREATE TABLE IF NOT EXISTS`, por isso NÃO altera tabelas já
 * existentes; estas migrações aplicam as alterações a bases antigas (produção).
 * Extraídas do worker para serem testáveis em Node.
 */
import type { Database } from 'sql.js'
import { poupancaTotal } from '../utils/poupanca-plano'
import type { ContaValorBase } from '../utils/valor-base'

/**
 * Migração do `Movimento`: adiciona `id_conta_contraparte`, `id_transferencia` e
 * o tipo de operação "Acerto". Como o SQLite não permite alterar a CHECK do
 * `tipo_operacao`, a tabela é reconstruída com o procedimento recomendado pelo
 * SQLite: create (`Movimento_novo`) → copy → drop → rename. Os triggers do
 * Movimento são removidos antes da cópia para não reaplicar os saldos, e
 * recriados a seguir (o `SCHEMA_SQL` é idempotente e volta a criá-los).
 *
 * Importante: NÃO renomear a tabela antiga (`Movimento` → `Movimento_antigo`).
 * O `ALTER TABLE … RENAME` reescreve os triggers de OUTRAS tabelas (Gasto,
 * Rendimento) para apontarem para o nome novo; depois do DROP ficavam a
 * apontar para uma tabela inexistente ("no such table: main.Movimento_antigo").
 * Ver `repararTriggersMovimento` para as bases que já ficaram assim.
 */
export function migrarMovimento(db: Database, schemaSql: string): void {
  const info = db.exec("PRAGMA table_info('Movimento')")
  const nomes = (info[0]?.values ?? []).map((linha) => String(linha[1]))
  if (nomes.includes('id_conta_contraparte')) return // já migrado

  // Remove todos os triggers que referem o Movimento — os dele e os de outras
  // tabelas (Gasto/Rendimento). Os dele, para a cópia não reaplicar os saldos;
  // os outros, porque o RENAME final valida-os enquanto o Movimento não existe.
  // O `SCHEMA_SQL` no fim recria-os todos.
  apagarTriggersQueReferem(db, 'Movimento')

  db.run(`
    CREATE TABLE Movimento_novo (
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
    INSERT INTO Movimento_novo (
      id_movimento, id_conta, tipo_operacao, data, descricao, valor,
      saldo_apos, criado_em, origem, origem_id, origem_investimento
    )
    SELECT
      id_movimento, id_conta, tipo_operacao, data, descricao, valor,
      saldo_apos, criado_em, origem, origem_id, origem_investimento
    FROM Movimento;
    DROP TABLE Movimento;
    ALTER TABLE Movimento_novo RENAME TO Movimento;
  `)

  // Recria triggers + índices (perdidos com o DROP) — o SCHEMA_SQL é idempotente.
  db.run(schemaSql)
}

/** Apaga os triggers cuja definição refere `tabela` (ou que estão definidos nela). */
function apagarTriggersQueReferem(db: Database, tabela: string): void {
  const res = db.exec(
    "SELECT name FROM sqlite_master WHERE type = 'trigger' AND (tbl_name = ? OR sql LIKE ?)",
    [tabela, `%${tabela}%`],
  )
  for (const linha of res[0]?.values ?? []) {
    db.run(`DROP TRIGGER IF EXISTS "${String(linha[0]).replace(/"/g, '""')}"`)
  }
}

/**
 * Reparação: bases migradas pela versão antiga de `migrarMovimento` (que
 * renomeava `Movimento` para `Movimento_antigo`) ficaram com triggers de outras
 * tabelas a apontar para `Movimento_antigo`, que já não existe. Apaga esses
 * triggers e reaplica o `SCHEMA_SQL` (idempotente), que os recria corretamente.
 */
export function repararTriggersMovimento(db: Database, schemaSql: string): void {
  const res = db.exec(
    "SELECT name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%Movimento_antigo%'",
  )
  const nomes = (res[0]?.values ?? []).map((linha) => String(linha[0]))
  if (!nomes.length) return
  for (const nome of nomes) db.run(`DROP TRIGGER IF EXISTS "${nome.replace(/"/g, '""')}"`)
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

/**
 * Migração do `Desafio`: acrescenta `data_inicio` (o desafio passa a ter data de
 * início e número de anos; a data de fim é calculada). Os desafios antigos
 * começam na data em que foram criados.
 */
export function migrarDesafioDataInicio(db: Database): void {
  const info = db.exec("PRAGMA table_info('Desafio')")
  const nomes = (info[0]?.values ?? []).map((linha) => String(linha[1]))
  if (!nomes.length || nomes.includes('data_inicio')) return
  db.run('ALTER TABLE Desafio ADD COLUMN data_inicio TEXT')
  db.run('UPDATE Desafio SET data_inicio = substr(criado_em, 1, 10) WHERE data_inicio IS NULL')
}

function colunas(db: Database, tabela: string): string[] {
  const info = db.exec(`PRAGMA table_info('${tabela}')`)
  return (info[0]?.values ?? []).map((linha) => String(linha[1]))
}

/**
 * Migração da poupança do plano: `Plano.poupanca_inicial`/`poupanca_inicial_em`
 * (fotografia ao criar o plano) e `Conta.atualizado_em` (com os triggers que a
 * mantêm, criados só aqui, depois de a coluna existir). O plano Ativo recebe a
 * fotografia agora; os anteriores ficam sem ela.
 *
 * Devolve `true` quando tirou alguma fotografia: o servidor tem de gravar a base
 * logo a seguir, senão a fotografia perdia-se e era tirada de novo (com outra
 * data) da próxima vez que a base fosse aberta.
 */
export function migrarPoupancaPlano(db: Database): boolean {
  const plano = colunas(db, 'Plano')
  if (plano.length && !plano.includes('poupanca_inicial')) {
    db.run('ALTER TABLE Plano ADD COLUMN poupanca_inicial INTEGER')
    db.run('ALTER TABLE Plano ADD COLUMN poupanca_inicial_em TEXT')
  }
  const conta = colunas(db, 'Conta')
  if (conta.length && !conta.includes('atualizado_em')) db.run('ALTER TABLE Conta ADD COLUMN atualizado_em TEXT')
  if (!plano.length || !conta.length) return false

  db.run(`
    CREATE TRIGGER IF NOT EXISTS trg_conta_atualizado_em_ins AFTER INSERT ON Conta
    BEGIN
      UPDATE Conta SET atualizado_em = datetime('now') WHERE id_conta = NEW.id_conta;
    END;
    CREATE TRIGGER IF NOT EXISTS trg_conta_atualizado_em_upd AFTER UPDATE OF valor, valor_atual, valor_investido ON Conta
    BEGIN
      UPDATE Conta SET atualizado_em = datetime('now') WHERE id_conta = NEW.id_conta;
    END;
  `)

  const ativos = db.exec("SELECT mes_ano, sigla_da_moeda FROM Plano WHERE estado = 'Ativo' AND poupanca_inicial IS NULL")
  if (!ativos[0]?.values.length) return false
  const res = db.exec(
    'SELECT id_conta, nome, moeda, sigla_da_moeda, tipo_de_conta, subtipo_de_conta, valor, valor_atual FROM Conta',
  )
  const cols = res[0]?.columns ?? []
  const contas = (res[0]?.values ?? []).map(
    (linha) => Object.fromEntries(cols.map((c, i) => [c, linha[i]])) as unknown as ContaValorBase,
  )
  for (const [mesAno, sigla] of ativos[0].values) {
    db.run("UPDATE Plano SET poupanca_inicial = ?, poupanca_inicial_em = datetime('now') WHERE mes_ano = ?", [
      poupancaTotal(contas, String(sigla)),
      String(mesAno),
    ])
  }
  return true
}

/**
 * Aplica as migrações. Devolve `true` quando alguma mudou dados que têm de ficar
 * gravados (a fotografia da poupança do plano); o resto é idempotente.
 */
export function garantirSchemaSync(db: Database, schemaSql: string): boolean {
  repararTriggersMovimento(db, schemaSql)
  migrarMovimento(db, schemaSql)
  migrarTriggerAcerto(db, schemaSql)
  migrarDesafioDataInicio(db)
  const dadosAlterados = migrarPoupancaPlano(db)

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
  return dadosAlterados
}
