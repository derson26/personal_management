/**
 * Migrações de schema do SQLite local (sql.js).
 *
 * O `SCHEMA_SQL` usa `CREATE TABLE IF NOT EXISTS`, por isso NÃO altera tabelas já
 * existentes; estas migrações aplicam as alterações a bases antigas (produção).
 * Extraídas do worker para serem testáveis em Node.
 */
import type { Database } from 'sql.js'
import { criarContextoSqlJs } from './contexto-sqljs'
import { passarLembretesPresos } from './lembretes'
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

/**
 * Migração do tipo de conta «Carteira» (carteira física / bolso): alarga a CHECK
 * do `Conta.tipo_de_conta`. Reconstruir a tabela `Conta` obrigaria a reconstruir
 * todas as que a referem; como só se acrescenta um valor permitido (os dados
 * existentes continuam válidos), usa-se o procedimento do SQLite para mudanças
 * que não alteram o formato em disco: editar o SQL da tabela com
 * `writable_schema` e subir o `schema_version`.
 */
export function migrarTipoCarteira(db: Database): void {
  const res = db.exec("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'Conta'")
  const sql = String(res[0]?.values?.[0]?.[0] ?? '')
  const antigo = "'Refeição', 'Investimento')"
  if (!sql || sql.includes("'Carteira'") || !sql.includes(antigo)) return
  const versao = Number(db.exec('PRAGMA schema_version')[0]?.values?.[0]?.[0] ?? 0)
  db.run('PRAGMA writable_schema = ON')
  try {
    db.run("UPDATE sqlite_master SET sql = ? WHERE type = 'table' AND name = 'Conta'", [
      sql.replace(antigo, "'Refeição', 'Investimento', 'Carteira')"),
    ])
    db.run(`PRAGMA schema_version = ${versao + 1}`)
  } finally {
    db.run('PRAGMA writable_schema = OFF')
  }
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
    db.run(
      "UPDATE Plano SET poupanca_inicial = ?, poupanca_inicial_em = datetime('now') WHERE mes_ano = ? AND sigla_da_moeda = ?",
      [poupancaTotal(contas, String(sigla)), String(mesAno), String(sigla)],
    )
  }
  return true
}

/**
 * Migração «quem inseriu»: `Gasto`/`Rendimento` ganham `inserido_por` (nome ou
 * email da conta que criou o registo) e `inserido_em` (data/hora UTC da
 * inserção), gravados pelo servidor. Os registos antigos ficam a NULL.
 */
export function migrarInseridoPor(db: Database): void {
  for (const tabela of ['Gasto', 'Rendimento']) {
    const nomes = colunas(db, tabela)
    if (!nomes.length) continue
    for (const coluna of ['inserido_por', 'inserido_em']) {
      if (!nomes.includes(coluna)) db.run(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} TEXT`)
    }
  }
}

/**
 * Migração «plano da transferência»: `Movimento.mes_plano` guarda o plano
 * (MM-AAAA) para o qual a transferência conta (o Ativo quando foi registada).
 * Os movimentos antigos ficam a NULL e continuam a contar pelo mês da data.
 */
export function migrarMovimentoMesPlano(db: Database): void {
  const nomes = colunas(db, 'Movimento')
  if (nomes.length && !nomes.includes('mes_plano')) db.run('ALTER TABLE Movimento ADD COLUMN mes_plano TEXT')
}

/** Extrai o `CREATE TABLE IF NOT EXISTS <tabela> (...);` do schema. */
function criarTabelaDoSchema(schemaSql: string, tabela: string): string {
  const inicio = schemaSql.indexOf(`CREATE TABLE IF NOT EXISTS ${tabela} (`)
  if (inicio < 0) throw new Error(`Tabela ${tabela} não encontrada no schema`)
  const fim = schemaSql.indexOf('\n);', inicio)
  return schemaSql.slice(inicio, fim + 3)
}

/** Colunas normais de uma tabela (sem as colunas geradas). */
function colunasNormais(db: Database, tabela: string): string[] {
  const info = db.exec(`PRAGMA table_xinfo('${tabela}')`)
  // `hidden`: 0 = normal; 2/3 = coluna gerada.
  return (info[0]?.values ?? []).filter((linha) => Number(linha[6]) === 0).map((linha) => String(linha[1]))
}

/** Índices que dependem das colunas novas (não podem estar no schema: bases antigas). */
function indicesPlanoMoeda(db: Database): void {
  if (colunasNormais(db, 'Percentagem_Plano').includes('sigla_da_moeda')) {
    db.run('CREATE INDEX IF NOT EXISTS idx_percentagem_plano_plano ON Percentagem_Plano(mes_ano, sigla_da_moeda)')
  }
  const plano = db.exec("PRAGMA table_xinfo('Plano')")
  if ((plano[0]?.values ?? []).some((linha) => linha[1] === 'id_plano')) {
    db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_plano_id ON Plano(id_plano)')
  }
}

/**
 * Migração «um plano por mês e por moeda»: o `Plano` passa a ter a chave
 * (mes_ano, sigla_da_moeda) e a coluna `id_plano`; o `Percentagem_Plano` ganha a
 * moeda (a do plano desse mês); `Gasto` e `Rendimento` deixam a chave estrangeira
 * para `Plano(mes_ano)` (deixava de ser válida). As quatro tabelas são
 * reconstruídas (criar nova → copiar → apagar → renomear) e os triggers e índices
 * recriados a partir do schema. Devolve `true` quando migrou (há dados a gravar).
 */
export function migrarPlanoMoeda(db: Database, schemaSql: string): boolean {
  const info = db.exec("PRAGMA table_info('Plano')")
  const chave = (info[0]?.values ?? []).filter((linha) => Number(linha[5]) > 0)
  if (chave.length !== 1) {
    indicesPlanoMoeda(db)
    return false // base nova ou já migrada
  }

  const tabelas = ['Plano', 'Percentagem_Plano', 'Gasto', 'Rendimento'] as const
  db.run('BEGIN')
  try {
    for (const tabela of tabelas) {
      db.run(
        criarTabelaDoSchema(schemaSql, tabela).replace(
          `CREATE TABLE IF NOT EXISTS ${tabela} (`,
          `CREATE TABLE ${tabela}_novo (`,
        ),
      )
      const antigas = colunasNormais(db, tabela)
      const comuns = colunasNormais(db, `${tabela}_novo`).filter((c) => antigas.includes(c))
      if (tabela === 'Percentagem_Plano') {
        // A moeda das percentagens é a do plano desse mês (havia um só por mês).
        const lista = comuns.filter((c) => c !== 'sigla_da_moeda')
        db.run(`
          INSERT INTO Percentagem_Plano_novo (${lista.join(', ')}, sigla_da_moeda)
          SELECT ${lista.map((c) => `p.${c}`).join(', ')},
                 COALESCE((SELECT pl.sigla_da_moeda FROM Plano pl WHERE pl.mes_ano = p.mes_ano),
                          (SELECT sigla_da_moeda FROM Plano LIMIT 1), 'EUR')
            FROM Percentagem_Plano p`)
      } else {
        db.run(`INSERT INTO ${tabela}_novo (${comuns.join(', ')}) SELECT ${comuns.join(', ')} FROM ${tabela}`)
      }
    }
    for (const tabela of [...tabelas].reverse()) db.run(`DROP TABLE ${tabela}`)
    for (const tabela of tabelas) db.run(`ALTER TABLE ${tabela}_novo RENAME TO ${tabela}`)
    // Triggers (Gasto/Rendimento/Percentagem) e índices voltam a ser criados.
    db.run(schemaSql)
    db.run('COMMIT')
  } catch (erro) {
    db.run('ROLLBACK')
    throw erro
  }
  indicesPlanoMoeda(db)
  return true
}

/** Histórico dos reforços do plano (tabela nova; os reforços antigos não têm histórico). */
export function migrarReforcoPlano(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS Reforco_Plano (
      id_reforco INTEGER PRIMARY KEY AUTOINCREMENT,
      mes_ano TEXT NOT NULL,
      sigla_da_moeda TEXT NOT NULL,
      categoria TEXT NOT NULL CHECK (categoria IN ('Necessidade', 'Lazer')),
      valor INTEGER NOT NULL CHECK (valor != 0),
      reforco_apos INTEGER NOT NULL CHECK (reforco_apos >= 0),
      inserido_por TEXT,
      inserido_em TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `)
}

/** Lembretes de gastos (tabela nova). */
export function migrarLembreteGasto(db: Database): void {
  db.run(`
CREATE TABLE IF NOT EXISTS Lembrete_Gasto (
  id_lembrete INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_gasto TEXT NOT NULL CHECK (tipo_de_gasto IN ('Necessidade', 'Lazer', 'Poupanca')),
  subtipo TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL,
  data TEXT NOT NULL CHECK (data GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  inserido_por TEXT,
  inserido_em TEXT
);
CREATE INDEX IF NOT EXISTS idx_lembrete_gasto_plano ON Lembrete_Gasto(mes_ano, sigla_da_moeda);
  `)
}

/** Lembretes de rendimentos (tabela nova). */
export function migrarLembreteRendimento(db: Database): void {
  db.run(`
CREATE TABLE IF NOT EXISTS Lembrete_Rendimento (
  id_lembrete INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_rendimento TEXT NOT NULL CHECK (tipo_de_rendimento IN ('Salario', 'Por Categoria', 'Outros Rendimentos')),
  -- Só no tipo «Por Categoria».
  categoria TEXT CHECK (categoria IS NULL OR categoria IN ('Necessidade', 'Lazer', 'Poupanca')),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL,
  data TEXT NOT NULL CHECK (data GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  inserido_por TEXT,
  inserido_em TEXT,
  -- Só informativo (não cria rendimento nem mexe em saldos).
  estado TEXT NOT NULL DEFAULT 'Não Recebido' CHECK (estado IN ('Recebido', 'Não Recebido'))
);
CREATE INDEX IF NOT EXISTS idx_lembrete_rendimento_plano ON Lembrete_Rendimento(mes_ano, sigla_da_moeda);
  `)
}

/** Estado dos lembretes de gastos (Pago/Não Pago). Os antigos ficam «Não Pago». */
export function migrarLembreteEstado(db: Database): void {
  const nomes = colunas(db, 'Lembrete_Gasto')
  if (!nomes.length || nomes.includes('estado')) return
  db.run(
    "ALTER TABLE Lembrete_Gasto ADD COLUMN estado TEXT NOT NULL DEFAULT 'Não Pago' CHECK (estado IN ('Pago', 'Não Pago'))",
  )
}

/** Ligação do lembrete ao gasto ou rendimento que lhe deu origem (NULL nos antigos). */
export function migrarLembreteOrigem(db: Database): void {
  for (const [tabela, coluna, origem] of [
    ['Lembrete_Gasto', 'id_gasto', 'Gasto'],
    ['Lembrete_Rendimento', 'id_rendimento', 'Rendimento'],
  ] as const) {
    const nomes = colunas(db, tabela)
    if (!nomes.length || nomes.includes(coluna)) continue
    db.run(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} INTEGER REFERENCES ${origem}(${coluna}) ON DELETE SET NULL`)
  }
}

/**
 * Estado dos gastos (Pendente/Efetuado). Os antigos ficam «Efetuado». Corre antes
 * das outras migrações: elas reaplicam o schema, cujos triggers usam a coluna.
 */
export function migrarGastoEstado(db: Database): void {
  const nomes = colunas(db, 'Gasto')
  if (!nomes.length || nomes.includes('estado')) return
  db.run(
    "ALTER TABLE Gasto ADD COLUMN estado TEXT NOT NULL DEFAULT 'Efetuado' CHECK (estado IN ('Pendente', 'Efetuado'))",
  )
}

/** Transferências pendentes (tabela nova). */
export function migrarTransferenciaPendente(db: Database, schemaSql: string): void {
  db.run(criarTabelaDoSchema(schemaSql, 'Transferencia_Pendente'))
}

/** Taxas de câmbio da análise integrada (tabela nova). */
export function migrarTaxaCambio(db: Database): void {
  db.run(`
CREATE TABLE IF NOT EXISTS Taxa_Cambio (
  id_taxa INTEGER PRIMARY KEY AUTOINCREMENT,
  sigla_destino TEXT NOT NULL CHECK (length(sigla_destino) = 3),
  sigla_moeda TEXT NOT NULL CHECK (length(sigla_moeda) = 3 AND sigla_moeda != sigla_destino),
  valor REAL NOT NULL CHECK (valor > 0),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sigla_destino, sigla_moeda)
);
CREATE TRIGGER IF NOT EXISTS trg_taxa_cambio_atualizado_em AFTER UPDATE OF valor ON Taxa_Cambio
BEGIN
  UPDATE Taxa_Cambio SET atualizado_em = datetime('now') WHERE id_taxa = NEW.id_taxa;
END;
  `)
}

/**
 * Rendimento «Por Categoria» (reforça só Necessidade, Lazer ou Poupança): alarga
 * a CHECK do `Rendimento.tipo_de_rendimento` (com `writable_schema`, como em
 * `migrarTipoCarteira`: só se acrescenta um valor permitido) e acrescenta a
 * coluna `categoria`.
 */
export function migrarRendimentoPorCategoria(db: Database): void {
  const nomes = colunas(db, 'Rendimento')
  if (!nomes.length) return
  if (!nomes.includes('categoria')) {
    db.run(
      "ALTER TABLE Rendimento ADD COLUMN categoria TEXT CHECK (categoria IS NULL OR categoria IN ('Necessidade', 'Lazer', 'Poupanca'))",
    )
  }
  const res = db.exec("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'Rendimento'")
  const sql = String(res[0]?.values?.[0]?.[0] ?? '')
  const antigo = "'Outros Rendimentos'"
  if (!sql || sql.includes("'Por Categoria'") || !sql.includes(antigo)) return
  const versao = Number(db.exec('PRAGMA schema_version')[0]?.values?.[0]?.[0] ?? 0)
  db.run('PRAGMA writable_schema = ON')
  try {
    db.run("UPDATE sqlite_master SET sql = ? WHERE type = 'table' AND name = 'Rendimento'", [
      sql.replace(antigo, "'Outros Rendimentos', 'Por Categoria'"),
    ])
    db.run(`PRAGMA schema_version = ${versao + 1}`)
  } finally {
    db.run('PRAGMA writable_schema = OFF')
  }
}

/**
 * Ações (posições): acrescenta o preço médio, o Preço Ao Qual Venderia Hoje
 * (PAQVH) — por unidade, em cêntimos — e a estratégia (Manter/Acumular).
 */
export function migrarEstrategiaPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length) return
  if (!nomes.includes('preco_medio')) {
    db.run(
      'ALTER TABLE Posicao_Investimento ADD COLUMN preco_medio INTEGER CHECK (preco_medio IS NULL OR preco_medio >= 0)',
    )
  }
  if (!nomes.includes('preco_venda_hoje')) {
    db.run(
      'ALTER TABLE Posicao_Investimento ADD COLUMN preco_venda_hoje INTEGER CHECK (preco_venda_hoje IS NULL OR preco_venda_hoje >= 0)',
    )
  }
  if (!nomes.includes('estrategia')) {
    db.run(
      "ALTER TABLE Posicao_Investimento ADD COLUMN estrategia TEXT CHECK (estrategia IS NULL OR estrategia IN ('Manter', 'Acumular'))",
    )
  }
}

/**
 * Moeda do ativo de cada ação (posição) e a taxa de câmbio manual para a moeda
 * da conta. As ações antigas ficam com NULL (= moeda da conta).
 */
export function migrarMoedaPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length) return
  if (!nomes.includes('sigla_da_moeda')) db.run('ALTER TABLE Posicao_Investimento ADD COLUMN sigla_da_moeda TEXT')
  if (!nomes.includes('taxa_cambio')) {
    db.run(
      'ALTER TABLE Posicao_Investimento ADD COLUMN taxa_cambio REAL CHECK (taxa_cambio IS NULL OR taxa_cambio > 0)',
    )
  }
}

/** Capitalização de mercado de cada ação (Nano Cap ... Mega Cap; NULL = sem). */
export function migrarCapitalizacaoPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length || nomes.includes('capitalizacao')) return
  db.run(
    "ALTER TABLE Posicao_Investimento ADD COLUMN capitalizacao TEXT CHECK (capitalizacao IS NULL OR capitalizacao IN ('Nano Cap', 'Micro Cap', 'Small Cap', 'Mid Cap', 'Large Cap', 'Mega Cap'))",
  )
}

/** Último preço (last price) de cada ação, por unidade, em cêntimos (NULL = sem). */
export function migrarUltimoPrecoPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length || nomes.includes('preco_ultimo')) return
  db.run('ALTER TABLE Posicao_Investimento ADD COLUMN preco_ultimo INTEGER CHECK (preco_ultimo IS NULL OR preco_ultimo >= 0)')
}

/** País do ativo e bolsa de negociação (nome e código) de cada ação; opcionais (NULL = sem). */
export function migrarBolsaPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length) return
  for (const coluna of ['pais', 'bolsa_nome', 'bolsa_codigo']) {
    if (!nomes.includes(coluna)) db.run(`ALTER TABLE Posicao_Investimento ADD COLUMN ${coluna} TEXT`)
  }
}

/** Data/hora (UTC) da última atualização de cada ação (NULL nas antigas, até serem editadas). */
export function migrarAtualizacaoPosicao(db: Database): void {
  const nomes = colunas(db, 'Posicao_Investimento')
  if (!nomes.length || nomes.includes('atualizado_em')) return
  db.run('ALTER TABLE Posicao_Investimento ADD COLUMN atualizado_em TEXT')
}

/** Tipos de rendimento que deixaram de ser rendimentos do plano (passam a movimentos do extrato). */
export const TIPOS_RENDIMENTO_PARA_EXTRATO = ['Deposito', 'Transferência Bancária'] as const

/**
 * Depósitos e transferências bancárias deixam de ser rendimentos do plano (não
 * são repartidos por Necessidade, Lazer e Poupança): cada um passa a ser só o
 * movimento `Depósito` que já tinha no extrato da conta (o saldo não muda).
 * Devolve `true` quando converteu algum (a base tem de ser gravada).
 */
export function migrarRendimentosParaExtrato(db: Database): boolean {
  if (!colunas(db, 'Rendimento').length) return false
  const marcas = TIPOS_RENDIMENTO_PARA_EXTRATO.map(() => '?').join(', ')
  const ids = (db.exec(`SELECT id_rendimento FROM Rendimento WHERE tipo_de_rendimento IN (${marcas})`, [
    ...TIPOS_RENDIMENTO_PARA_EXTRATO,
  ])[0]?.values ?? []).map((linha) => Number(linha[0]))
  if (!ids.length) return false
  db.run('BEGIN')
  try {
    for (const id of ids) {
      // Desliga o movimento do rendimento (o trigger de apagar o rendimento já não o leva).
      db.run(
        "UPDATE Movimento SET origem = NULL, origem_id = NULL, tipo_operacao = 'Depósito' WHERE origem = 'Rendimento' AND origem_id = ?",
        [id],
      )
      db.run('DELETE FROM Rendimento WHERE id_rendimento = ?', [id])
    }
    db.run('COMMIT')
  } catch (erro) {
    db.run('ROLLBACK')
    throw erro
  }
  return true
}

/** `PRAGMA user_version` das bases que já passaram por `migrarLembretesPresos`. */
const VERSAO_LEMBRETES_PRESOS = 1

/**
 * Passa para o plano Ativo os lembretes que tinham ficado num plano anterior. Corre uma
 * só vez por base (marcada no `user_version`), para não repor os que forem excluídos.
 */
export function migrarLembretesPresos(db: Database): boolean {
  if (Number(db.exec('PRAGMA user_version')[0]?.values[0]?.[0] ?? 0) >= VERSAO_LEMBRETES_PRESOS) return false
  if (!colunas(db, 'Plano').length) return false
  const ctx = criarContextoSqlJs(db)
  const copiados = ctx.transacao(() => passarLembretesPresos(ctx))
  db.run(`PRAGMA user_version = ${VERSAO_LEMBRETES_PRESOS}`)
  return copiados > 0
}

/**
 * Aplica as migrações. Devolve `true` quando alguma mudou dados que têm de ficar
 * gravados (a fotografia da poupança do plano); o resto é idempotente.
 */
export function garantirSchemaSync(db: Database, schemaSql: string): boolean {
  migrarGastoEstado(db)
  repararTriggersMovimento(db, schemaSql)
  migrarMovimento(db, schemaSql)
  migrarMovimentoMesPlano(db)
  migrarTriggerAcerto(db, schemaSql)
  migrarDesafioDataInicio(db)
  const planoMoeda = migrarPlanoMoeda(db, schemaSql)
  migrarInseridoPor(db)
  migrarRendimentoPorCategoria(db)
  migrarTipoCarteira(db)
  migrarReforcoPlano(db)
  migrarTaxaCambio(db)
  migrarLembreteGasto(db)
  migrarLembreteEstado(db)
  migrarLembreteRendimento(db)
  migrarLembreteOrigem(db)
  migrarTransferenciaPendente(db, schemaSql)
  migrarEstrategiaPosicao(db)
  migrarMoedaPosicao(db)
  migrarCapitalizacaoPosicao(db)
  migrarUltimoPrecoPosicao(db)
  migrarBolsaPosicao(db)
  migrarAtualizacaoPosicao(db)
  const extrato = migrarRendimentosParaExtrato(db)
  const dadosAlterados = migrarPoupancaPlano(db) || planoMoeda || extrato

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
  // triggers (bases antigas tinham a versão sem id explícito). Os do Gasto têm em
  // conta o estado: um gasto pendente não tem movimento.
  db.run(`
    DROP TRIGGER IF EXISTS trg_gasto_criar_movimento;
    DROP TRIGGER IF EXISTS trg_gasto_sincronizar_movimento;
    DROP TRIGGER IF EXISTS trg_rendimento_criar_movimento;
    CREATE TRIGGER trg_gasto_criar_movimento AFTER INSERT ON Gasto
    WHEN NEW.estado = 'Efetuado'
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
    CREATE TRIGGER trg_gasto_sincronizar_movimento AFTER UPDATE ON Gasto
    BEGIN
      UPDATE Movimento
         SET id_conta = NEW.id_conta,
             data = COALESCE(NEW.data, substr(NEW.mes_ano, 4, 4) || '-' || substr(NEW.mes_ano, 1, 2) || '-01'),
             descricao = NEW.descricao,
             valor = -NEW.valor
       WHERE origem = 'Gasto' AND origem_id = NEW.id_gasto AND NEW.estado = 'Efetuado';
      -- Efetuado -> Pendente: o valor volta para a conta.
      DELETE FROM Movimento
       WHERE origem = 'Gasto' AND origem_id = NEW.id_gasto AND NEW.estado = 'Pendente';
      -- Pendente -> Efetuado: só agora a conta é debitada.
      INSERT INTO Movimento (id_movimento, id_conta, tipo_operacao, data, descricao, valor, origem, origem_id)
      SELECT
        -NEW.id_gasto * 2,
        NEW.id_conta,
        'Pagamento',
        COALESCE(NEW.data, substr(NEW.mes_ano, 4, 4) || '-' || substr(NEW.mes_ano, 1, 2) || '-01'),
        NEW.descricao,
        -NEW.valor,
        'Gasto',
        NEW.id_gasto
       WHERE OLD.estado = 'Pendente' AND NEW.estado = 'Efetuado';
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
  const lembretes = migrarLembretesPresos(db)
  return dadosAlterados || lembretes
}
