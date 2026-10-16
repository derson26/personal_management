-- personal_management: esquema base (bootstrap de uma base de dados vazia).
--
-- Aplicado automaticamente por `npm run db:init` quando ainda não existem tabelas.
-- Depois disso, as alterações de schema devem ser feitas via MCP `sqlite`
-- (create_table / execute_sql); este ficheiro é a referência de arranque.
--
-- Convenções:
-- - dinheiro em CENTIMOS (INTEGER), ex.: 1050 = 10,50 €;
-- - percentagens enviadas em % (ex.: 10) e convertidas para decimal (0.10) por trigger AFTER,
--   porque o SQLite não permite alterar NEW num trigger BEFORE;
-- - triggers de Gasto/Rendimento debitam/creditam a Conta e revertem em UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS Plano (
  mes_ano TEXT PRIMARY KEY CHECK (
    length(mes_ano) = 7
    AND substr(mes_ano, 3, 1) = '-'
    AND substr(mes_ano, 1, 2) GLOB '[0-9][0-9]'
    AND substr(mes_ano, 4, 4) GLOB '[0-9][0-9][0-9][0-9]'
  ),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'Ativo' CHECK (estado IN ('Ativo', 'Anterior', 'Arquivado'))
);

CREATE TABLE IF NOT EXISTS Percentagem_Plano (
  id_percentagem_plano INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL REFERENCES Plano(mes_ano),
  percentagem_lazer REAL NOT NULL CHECK (percentagem_lazer >= 0),
  percentagem_poupanca REAL NOT NULL CHECK (percentagem_poupanca >= 0),
  percentagem_necessidade REAL NOT NULL CHECK (percentagem_necessidade >= 0),
  reforco_lazer INTEGER NOT NULL DEFAULT 0 CHECK (reforco_lazer >= 0),
  reforco_poupanca INTEGER NOT NULL DEFAULT 0 CHECK (reforco_poupanca >= 0),
  reforco_necessidade INTEGER NOT NULL DEFAULT 0 CHECK (reforco_necessidade >= 0)
);

CREATE TABLE IF NOT EXISTS Conta (
  id_conta INTEGER PRIMARY KEY AUTOINCREMENT,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_conta TEXT NOT NULL CHECK (tipo_de_conta IN ('Ordem', 'Poupança', 'Refeição', 'Investimento')),
  iban_id TEXT NOT NULL,
  valor INTEGER NOT NULL DEFAULT 0,
  nome TEXT NOT NULL,
  id_conta_mae INTEGER REFERENCES Conta(id_conta)
);

CREATE TABLE IF NOT EXISTS Gasto (
  id_gasto INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL REFERENCES Plano(mes_ano),
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_gasto TEXT NOT NULL CHECK (tipo_de_gasto IN ('Necessidade', 'Lazer', 'Poupanca')),
  subtipo TEXT NOT NULL CHECK (subtipo IN (
    'Habitação', 'Alimentação', 'Transporte', 'Saúde', 'Educação',
    'Comunicação e Subscrição', 'Pessoais', 'Financeiros / Obrigações', 'Outros'
  )),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Rendimento (
  id_rendimento INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL REFERENCES Plano(mes_ano),
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_rendimento TEXT NOT NULL CHECK (tipo_de_rendimento IN (
    'Salario', 'Transferência Bancária', 'Deposito', 'Outros Rendimentos'
  )),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Desafio (
  id_desafio INTEGER PRIMARY KEY AUTOINCREMENT,
  capital_inicial INTEGER NOT NULL CHECK (capital_inicial >= 0),
  objetivo_final INTEGER NOT NULL CHECK (objetivo_final > 0),
  esforco_mensal INTEGER NOT NULL CHECK (esforco_mensal >= 0),
  mes_inicio INTEGER NOT NULL CHECK (mes_inicio BETWEEN 1 AND 12),
  ano_inicio INTEGER NOT NULL,
  mes_fim INTEGER NOT NULL CHECK (mes_fim BETWEEN 1 AND 12),
  ano_fim INTEGER NOT NULL,
  saldo_acumulado INTEGER NOT NULL CHECK (saldo_acumulado >= 0)
);

CREATE TABLE IF NOT EXISTS Desafio_Plano_Deposito (
  id_deposito_plano_desafio INTEGER PRIMARY KEY AUTOINCREMENT,
  id_desafio INTEGER NOT NULL REFERENCES Desafio(id_desafio),
  mes_ano_pretacao TEXT,
  valor_a_depositar INTEGER NOT NULL CHECK (valor_a_depositar > 0),
  realizado INTEGER NOT NULL DEFAULT 0 CHECK (realizado IN (0, 1))
);

-- Posições de investimento (ações/ETF) numa Conta de tipo 'Investimento'.
-- Dinheiro em cêntimos; quantidade em unidades (REAL permite frações de ETF).
CREATE TABLE IF NOT EXISTS Posicao_Investimento (
  id_posicao INTEGER PRIMARY KEY AUTOINCREMENT,
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  tipo TEXT NOT NULL DEFAULT 'Ação' CHECK (tipo IN ('Ação', 'ETF', 'Fundo', 'Obrigação', 'Cripto', 'Outro')),
  ticker TEXT NOT NULL,
  nome TEXT,
  isin TEXT,
  quantidade REAL NOT NULL CHECK (quantidade > 0),
  preco_compra INTEGER NOT NULL CHECK (preco_compra >= 0),
  preco_atual INTEGER NOT NULL CHECK (preco_atual >= 0),
  comissao_compra INTEGER NOT NULL DEFAULT 0 CHECK (comissao_compra >= 0),
  comissao_venda INTEGER NOT NULL DEFAULT 0 CHECK (comissao_venda >= 0),
  sigla_da_moeda TEXT NOT NULL,
  data_compra TEXT
);

CREATE TABLE IF NOT EXISTS Seguranca (
  id_seguranca INTEGER PRIMARY KEY AUTOINCREMENT,
  password TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_percentagem_plano_mes_ano ON Percentagem_Plano(mes_ano);
CREATE INDEX IF NOT EXISTS idx_gasto_mes_ano ON Gasto(mes_ano);
CREATE INDEX IF NOT EXISTS idx_gasto_id_conta ON Gasto(id_conta);
CREATE INDEX IF NOT EXISTS idx_rendimento_mes_ano ON Rendimento(mes_ano);
CREATE INDEX IF NOT EXISTS idx_rendimento_id_conta ON Rendimento(id_conta);
CREATE INDEX IF NOT EXISTS idx_desafio_plano_deposito_id_desafio ON Desafio_Plano_Deposito(id_desafio);
CREATE INDEX IF NOT EXISTS idx_posicao_investimento_id_conta ON Posicao_Investimento(id_conta);
CREATE INDEX IF NOT EXISTS idx_conta_id_conta_mae ON Conta(id_conta_mae);

-- Percentagens: valida a soma em % antes da escrita e converte para decimal depois.
CREATE TRIGGER IF NOT EXISTS trg_percentagem_plano_validar BEFORE INSERT ON Percentagem_Plano
BEGIN
  SELECT RAISE(ABORT, 'A soma das percentagens deve ser 100%')
  WHERE abs(NEW.percentagem_lazer + NEW.percentagem_poupanca + NEW.percentagem_necessidade - 100.0) > 0.0001;
END;

CREATE TRIGGER IF NOT EXISTS trg_percentagem_plano_converter AFTER INSERT ON Percentagem_Plano
BEGIN
  UPDATE Percentagem_Plano
     SET percentagem_lazer = NEW.percentagem_lazer / 100.0,
         percentagem_poupanca = NEW.percentagem_poupanca / 100.0,
         percentagem_necessidade = NEW.percentagem_necessidade / 100.0
   WHERE id_percentagem_plano = NEW.id_percentagem_plano;
END;

CREATE TRIGGER IF NOT EXISTS trg_percentagem_plano_validar_update BEFORE UPDATE ON Percentagem_Plano
BEGIN
  SELECT RAISE(ABORT, 'A soma das percentagens deve ser 100%')
  WHERE abs(NEW.percentagem_lazer + NEW.percentagem_poupanca + NEW.percentagem_necessidade - 100.0) > 0.0001
    AND abs(NEW.percentagem_lazer + NEW.percentagem_poupanca + NEW.percentagem_necessidade - 1.0) > 0.0001;
END;

CREATE TRIGGER IF NOT EXISTS trg_percentagem_plano_converter_update AFTER UPDATE ON Percentagem_Plano
WHEN abs(NEW.percentagem_lazer + NEW.percentagem_poupanca + NEW.percentagem_necessidade - 100.0) <= 0.0001
BEGIN
  UPDATE Percentagem_Plano
     SET percentagem_lazer = NEW.percentagem_lazer / 100.0,
         percentagem_poupanca = NEW.percentagem_poupanca / 100.0,
         percentagem_necessidade = NEW.percentagem_necessidade / 100.0
   WHERE id_percentagem_plano = NEW.id_percentagem_plano;
END;

-- Gasto: debita a conta no INSERT, devolve no DELETE e reajusta no UPDATE.
CREATE TRIGGER IF NOT EXISTS trg_gasto_debitar_conta AFTER INSERT ON Gasto
BEGIN
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  UPDATE Conta SET valor = valor - NEW.valor
   WHERE id_conta = NEW.id_conta AND valor >= NEW.valor;
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta AND valor >= NEW.valor);
END;

CREATE TRIGGER IF NOT EXISTS trg_gasto_devolver_conta AFTER DELETE ON Gasto
BEGIN
  UPDATE Conta SET valor = valor + OLD.valor WHERE id_conta = OLD.id_conta;
END;

CREATE TRIGGER IF NOT EXISTS trg_gasto_reajustar_conta AFTER UPDATE ON Gasto
BEGIN
  UPDATE Conta SET valor = valor + OLD.valor WHERE id_conta = OLD.id_conta;
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  UPDATE Conta SET valor = valor - NEW.valor
   WHERE id_conta = NEW.id_conta AND valor >= NEW.valor;
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta AND valor >= NEW.valor);
END;

-- Rendimento: credita a conta no INSERT, reverte no DELETE e reajusta no UPDATE.
CREATE TRIGGER IF NOT EXISTS trg_rendimento_creditar_conta AFTER INSERT ON Rendimento
BEGIN
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  UPDATE Conta SET valor = valor + NEW.valor WHERE id_conta = NEW.id_conta;
END;

CREATE TRIGGER IF NOT EXISTS trg_rendimento_reverter_conta AFTER DELETE ON Rendimento
BEGIN
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE EXISTS (SELECT 1 FROM Conta WHERE id_conta = OLD.id_conta AND valor < OLD.valor);
  UPDATE Conta SET valor = valor - OLD.valor WHERE id_conta = OLD.id_conta;
END;

CREATE TRIGGER IF NOT EXISTS trg_rendimento_reajustar_conta AFTER UPDATE ON Rendimento
BEGIN
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE EXISTS (SELECT 1 FROM Conta WHERE id_conta = OLD.id_conta AND valor < OLD.valor);
  UPDATE Conta SET valor = valor - OLD.valor WHERE id_conta = OLD.id_conta;
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  UPDATE Conta SET valor = valor + NEW.valor WHERE id_conta = NEW.id_conta;
END;

-- Depósito realizado: credita o saldo acumulado do desafio (e reverte ao desfazer/apagar).
CREATE TRIGGER IF NOT EXISTS trg_deposito_realizar AFTER UPDATE ON Desafio_Plano_Deposito
WHEN NEW.realizado = 1 AND OLD.realizado = 0
BEGIN
  UPDATE Desafio SET saldo_acumulado = saldo_acumulado + NEW.valor_a_depositar
   WHERE id_desafio = NEW.id_desafio;
END;

CREATE TRIGGER IF NOT EXISTS trg_deposito_desfazer AFTER UPDATE ON Desafio_Plano_Deposito
WHEN NEW.realizado = 0 AND OLD.realizado = 1
BEGIN
  UPDATE Desafio SET saldo_acumulado = saldo_acumulado - NEW.valor_a_depositar
   WHERE id_desafio = NEW.id_desafio;
END;

CREATE TRIGGER IF NOT EXISTS trg_deposito_apagar AFTER DELETE ON Desafio_Plano_Deposito
WHEN OLD.realizado = 1
BEGIN
  UPDATE Desafio SET saldo_acumulado = saldo_acumulado - OLD.valor_a_depositar
   WHERE id_desafio = OLD.id_desafio;
END;

-- Posições só podem pertencer a contas do tipo 'Investimento'.
CREATE TRIGGER IF NOT EXISTS trg_posicao_conta_investimento_ins BEFORE INSERT ON Posicao_Investimento
BEGIN
  SELECT RAISE(ABORT, 'A conta tem de ser do tipo Investimento')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta AND tipo_de_conta = 'Investimento');
END;

CREATE TRIGGER IF NOT EXISTS trg_posicao_conta_investimento_upd BEFORE UPDATE ON Posicao_Investimento
BEGIN
  SELECT RAISE(ABORT, 'A conta tem de ser do tipo Investimento')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta AND tipo_de_conta = 'Investimento');
END;

-- Conta Poupança tem de estar associada a uma Conta 'Ordem' (conta mãe).
CREATE TRIGGER IF NOT EXISTS trg_conta_poupanca_validar_ins BEFORE INSERT ON Conta
BEGIN
  SELECT RAISE(ABORT, 'A conta Poupança tem de estar associada a uma conta à Ordem')
  WHERE NEW.tipo_de_conta = 'Poupança'
    AND (NEW.id_conta_mae IS NULL OR NOT EXISTS (
      SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta_mae AND tipo_de_conta = 'Ordem'
    ));
  SELECT RAISE(ABORT, 'Só contas Poupança podem ter uma conta associada')
  WHERE NEW.tipo_de_conta != 'Poupança' AND NEW.id_conta_mae IS NOT NULL;
END;

CREATE TRIGGER IF NOT EXISTS trg_conta_poupanca_validar_upd BEFORE UPDATE ON Conta
BEGIN
  SELECT RAISE(ABORT, 'A conta Poupança tem de estar associada a uma conta à Ordem')
  WHERE NEW.tipo_de_conta = 'Poupança'
    AND (NEW.id_conta_mae IS NULL OR NOT EXISTS (
      SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta_mae AND tipo_de_conta = 'Ordem'
    ));
  SELECT RAISE(ABORT, 'Só contas Poupança podem ter uma conta associada')
  WHERE NEW.tipo_de_conta != 'Poupança' AND NEW.id_conta_mae IS NOT NULL;
END;

-- Impede apagar uma conta à Ordem que ainda tenha contas Poupança associadas.
CREATE TRIGGER IF NOT EXISTS trg_conta_ordem_proteger BEFORE DELETE ON Conta
BEGIN
  SELECT RAISE(ABORT, 'Esta conta à Ordem tem contas Poupança associadas')
  WHERE OLD.tipo_de_conta = 'Ordem'
    AND EXISTS (SELECT 1 FROM Conta WHERE id_conta_mae = OLD.id_conta);
END;

-- Não criar um plano com data anterior ao plano ativo (o mais recente).
CREATE TRIGGER IF NOT EXISTS trg_plano_nao_anterior BEFORE INSERT ON Plano
BEGIN
  SELECT RAISE(ABORT, 'Não podes criar um plano com data anterior ao plano ativo')
  WHERE EXISTS (
    SELECT 1 FROM Plano
    WHERE (substr(mes_ano, 4, 4) * 12 + substr(mes_ano, 1, 2))
        > (substr(NEW.mes_ano, 4, 4) * 12 + substr(NEW.mes_ano, 1, 2))
  );
END;
