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

-- Um plano por mês E por moeda (ex.: Novembro 2026 em EUR e em USD).
-- `id_plano` («MM-AAAA|SIGLA») identifica o plano na app.
CREATE TABLE IF NOT EXISTS Plano (
  mes_ano TEXT NOT NULL CHECK (
    length(mes_ano) = 7
    AND substr(mes_ano, 3, 1) = '-'
    AND substr(mes_ano, 1, 2) GLOB '[0-9][0-9]'
    AND substr(mes_ano, 4, 4) GLOB '[0-9][0-9][0-9][0-9]'
  ),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'Ativo' CHECK (estado IN ('Ativo', 'Anterior', 'Arquivado')),
  -- Fotografia da poupança total (contas Poupança e de investimento, na moeda do
  -- plano) no momento em que o plano foi criado. Fixa; NULL nos planos antigos.
  poupanca_inicial INTEGER,
  poupanca_inicial_em TEXT,
  id_plano TEXT GENERATED ALWAYS AS (mes_ano || '|' || sigla_da_moeda) STORED,
  PRIMARY KEY (mes_ano, sigla_da_moeda)
);

CREATE TABLE IF NOT EXISTS Percentagem_Plano (
  id_percentagem_plano INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  percentagem_lazer REAL NOT NULL CHECK (percentagem_lazer >= 0),
  percentagem_poupanca REAL NOT NULL CHECK (percentagem_poupanca >= 0),
  percentagem_necessidade REAL NOT NULL CHECK (percentagem_necessidade >= 0),
  reforco_lazer INTEGER NOT NULL DEFAULT 0 CHECK (reforco_lazer >= 0),
  reforco_poupanca INTEGER NOT NULL DEFAULT 0 CHECK (reforco_poupanca >= 0),
  reforco_necessidade INTEGER NOT NULL DEFAULT 0 CHECK (reforco_necessidade >= 0),
  FOREIGN KEY (mes_ano, sigla_da_moeda) REFERENCES Plano(mes_ano, sigla_da_moeda)
);

-- Histórico dos reforços do plano (Necessidade e Lazer): uma linha por alteração,
-- gravada pelo servidor ao atualizar `Percentagem_Plano.reforco_*`. `valor` é a
-- diferença (positiva ao reforçar, negativa ao baixar) e `reforco_apos` o reforço
-- total da categoria depois da alteração.
CREATE TABLE IF NOT EXISTS Reforco_Plano (
  id_reforco INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('Necessidade', 'Lazer')),
  valor INTEGER NOT NULL CHECK (valor != 0),
  reforco_apos INTEGER NOT NULL CHECK (reforco_apos >= 0),
  inserido_por TEXT,
  inserido_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Taxas de câmbio da análise integrada (/contas/integrada), introduzidas pelo
-- utilizador e guardadas para funcionar sem internet: 1 unidade de
-- `sigla_destino` (a moeda para onde se converte, ex.: GBP) vale `valor` unidades
-- de `sigla_moeda` (a moeda das contas, ex.: EUR).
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

CREATE TABLE IF NOT EXISTS Conta (
  id_conta INTEGER PRIMARY KEY AUTOINCREMENT,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_conta TEXT NOT NULL CHECK (tipo_de_conta IN ('Ordem', 'Poupança', 'Refeição', 'Investimento', 'Carteira')),
  -- Subtipo aplicável apenas a contas Poupança (obrigatório nesse caso, NULL nos restantes tipos).
  subtipo_de_conta TEXT CHECK (
    subtipo_de_conta IS NULL
    OR subtipo_de_conta IN ('Poupança Normal', 'Poupança Investimento', 'Poupança Seguro')
  ),
  iban_id TEXT NOT NULL,
  valor INTEGER NOT NULL DEFAULT 0,
  valor_investido INTEGER NOT NULL DEFAULT 0,
  valor_atual INTEGER NOT NULL DEFAULT 0,
  nome TEXT NOT NULL,
  id_conta_mae INTEGER REFERENCES Conta(id_conta),
  -- Última alteração do saldo ou da carteira (mantida por trigger).
  atualizado_em TEXT
);

-- Gasto e Rendimento pertencem ao plano do seu mês na moeda da conta
-- (mes_ano + sigla_da_moeda); a regra é aplicada pela app.
CREATE TABLE IF NOT EXISTS Gasto (
  id_gasto INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_gasto TEXT NOT NULL CHECK (tipo_de_gasto IN ('Necessidade', 'Lazer', 'Poupanca')),
  subtipo TEXT NOT NULL CHECK (subtipo IN (
    'Habitação', 'Alimentação', 'Transporte', 'Saúde', 'Educação',
    'Comunicação e Subscrição', 'Pessoais', 'Financeiros / Obrigações', 'Outros'
  )),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL,
  data TEXT,
  -- Quem inseriu (nome ou email da conta) e quando (UTC), gravados pelo servidor ao criar.
  inserido_por TEXT,
  inserido_em TEXT,
  -- «Pendente»: conta para o plano, mas não tem Movimento (não sai da conta) até
  -- passar a «Efetuado».
  estado TEXT NOT NULL DEFAULT 'Efetuado' CHECK (estado IN ('Pendente', 'Efetuado'))
);

-- Transferências pendentes: ainda não mexem em saldos nem criam movimentos. Ao
-- passarem a «Efetuado» o servidor faz a transferência e apaga a linha
-- (`efetuarTransferencia` em app/db/operacoes.ts).
CREATE TABLE IF NOT EXISTS Transferencia_Pendente (
  id_pendente INTEGER PRIMARY KEY AUTOINCREMENT,
  id_conta_origem INTEGER NOT NULL REFERENCES Conta(id_conta),
  id_conta_destino INTEGER NOT NULL REFERENCES Conta(id_conta),
  valor INTEGER NOT NULL CHECK (valor > 0),
  taxa INTEGER NOT NULL DEFAULT 0 CHECK (taxa >= 0),
  cambio REAL CHECK (cambio IS NULL OR cambio > 0),
  data TEXT NOT NULL CHECK (data GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  descricao TEXT NOT NULL DEFAULT '',
  inserido_por TEXT,
  inserido_em TEXT
);

-- Lembretes de gastos (ex.: débitos fixos): avisos com a data do débito/pagamento,
-- por plano (mês + moeda). Não mexem em saldos. Ao criar um plano novo, os
-- lembretes do plano anterior da mesma moeda são copiados para ele (com a data
-- no mês novo); os que já não servem excluem-se.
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
  inserido_em TEXT,
  -- Só informativo (não cria gasto nem mexe em saldos).
  estado TEXT NOT NULL DEFAULT 'Não Pago' CHECK (estado IN ('Pago', 'Não Pago')),
  -- Gasto que lhe deu origem (NULL nos inseridos à mão e nas cópias para um plano novo).
  id_gasto INTEGER REFERENCES Gasto(id_gasto) ON DELETE SET NULL
);

-- Lembretes de rendimentos (ex.: salário): como os de gastos, com a data em que se
-- espera receber.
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
  estado TEXT NOT NULL DEFAULT 'Não Recebido' CHECK (estado IN ('Recebido', 'Não Recebido')),
  -- Rendimento que lhe deu origem (NULL nos inseridos à mão e nas cópias para um plano novo).
  id_rendimento INTEGER REFERENCES Rendimento(id_rendimento) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS Rendimento (
  id_rendimento INTEGER PRIMARY KEY AUTOINCREMENT,
  mes_ano TEXT NOT NULL,
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  tipo_de_rendimento TEXT NOT NULL CHECK (tipo_de_rendimento IN (
    'Salario', 'Transferência Bancária', 'Deposito', 'Outros Rendimentos', 'Por Categoria'
  )),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL,
  data TEXT,
  -- Quem inseriu (nome ou email da conta) e quando (UTC), gravados pelo servidor ao criar.
  inserido_por TEXT,
  inserido_em TEXT,
  -- Só no tipo «Por Categoria»: a categoria do plano que o rendimento reforça
  -- (não é repartido pelas percentagens). NULL nos outros tipos.
  categoria TEXT CHECK (categoria IS NULL OR categoria IN ('Necessidade', 'Lazer', 'Poupanca'))
);

-- Simulação de retorno: o utilizador define uma percentagem alvo e uma data de
-- maturidade. No momento da criação, os valores ficam fixos (snapshot):
-- `valor_base` (poupança), `duracao` (meses), `valor_retorno` e
-- `total_vencimento`. Percentagem guardada em % (ex.: 10 = 10%).
-- Só pode existir um desafio por moeda.
CREATE TABLE IF NOT EXISTS Desafio (
  id_desafio INTEGER PRIMARY KEY AUTOINCREMENT,
  moeda TEXT NOT NULL,
  sigla_da_moeda TEXT NOT NULL,
  percentagem REAL NOT NULL CHECK (percentagem > 0),
  data_fim TEXT NOT NULL CHECK (
    length(data_fim) = 10
    AND data_fim GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
  ),
  valor_base INTEGER NOT NULL DEFAULT 0,
  duracao INTEGER NOT NULL DEFAULT 0,
  valor_retorno INTEGER NOT NULL DEFAULT 0,
  total_vencimento INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  -- Data de início (AAAA-MM-DD); a data de fim = início + duração (em meses).
  data_inicio TEXT
);

-- Posições de investimento (ações/ETF) numa conta de investimento: tipo
-- 'Investimento' ou uma Poupança do subtipo 'Poupança Investimento'.
-- Dinheiro em cêntimos; quantidade em unidades (REAL permite frações de ETF).
-- Registo meramente informativo: ticker + quantidade; os valores monetários são
-- geridos na Conta (valor líquido / valor investido / valor atual).
CREATE TABLE IF NOT EXISTS Posicao_Investimento (
  id_posicao INTEGER PRIMARY KEY AUTOINCREMENT,
  id_conta INTEGER NOT NULL REFERENCES Conta(id_conta),
  tipo TEXT NOT NULL DEFAULT 'Ação' CHECK (tipo IN ('Ação', 'ETF', 'Fundo', 'Obrigação', 'Cripto', 'Outro')),
  ticker TEXT NOT NULL,
  nome TEXT,
  isin TEXT,
  industria TEXT,
  quantidade REAL NOT NULL CHECK (quantidade > 0),
  data_compra TEXT,
  -- Estratégia do utilizador (opcionais): preços por unidade em cêntimos, na moeda da conta.
  preco_medio INTEGER CHECK (preco_medio IS NULL OR preco_medio >= 0),
  preco_venda_hoje INTEGER CHECK (preco_venda_hoje IS NULL OR preco_venda_hoje >= 0),
  -- Último preço (last price) por unidade, em cêntimos, na moeda do ativo.
  preco_ultimo INTEGER CHECK (preco_ultimo IS NULL OR preco_ultimo >= 0),
  estrategia TEXT CHECK (estrategia IS NULL OR estrategia IN ('Manter', 'Acumular')),
  -- Moeda do ativo (os preços estão nesta moeda; NULL = moeda da conta) e taxa de
  -- câmbio manual: 1 unidade da moeda do ativo = `taxa_cambio` unidades da moeda da conta.
  sigla_da_moeda TEXT,
  taxa_cambio REAL CHECK (taxa_cambio IS NULL OR taxa_cambio > 0),
  -- Capitalização de mercado do ativo (opcional).
  capitalizacao TEXT CHECK (capitalizacao IS NULL OR capitalizacao IN ('Nano Cap', 'Micro Cap', 'Small Cap', 'Mid Cap', 'Large Cap', 'Mega Cap')),
  -- País do ativo e bolsa de negociação (nome e código, ex.: NASDAQ / XNAS); opcionais.
  pais TEXT,
  bolsa_nome TEXT,
  bolsa_codigo TEXT,
  -- Última atualização (UTC): gravada pelo servidor ao registar e ao editar a ação.
  atualizado_em TEXT
);

-- Extrato de movimentos bancários de uma Conta (livro-razão).
-- - `data` no formato AAAA-MM-DD (dia/mês/ano) para permitir filtrar por dia, mês ou ano;
-- - `valor` com sinal: negativo = débito (saída), positivo = crédito (entrada), em cêntimos;
-- - `saldo_apos` é o saldo da conta após este movimento (calculado por trigger).
CREATE TABLE IF NOT EXISTS Movimento (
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
  -- 1 = movimento de investimento (saldo líquido -> carteira); usado pelo trigger
  -- que reverte o `valor_investido` quando o movimento é apagado.
  origem_investimento INTEGER NOT NULL DEFAULT 0,
  -- Conta contraparte (para transferências: a outra conta da operação). NULL para
  -- movimentos que não são transferências.
  id_conta_contraparte INTEGER,
  -- Identificador estável da transferência (partilhado pelas duas pernas, débito e
  -- crédito). Usado para anular a transferência por inteiro e para a sincronização.
  id_transferencia INTEGER,
  -- Plano (MM-AAAA, na moeda da conta) para o qual a transferência conta: o plano
  -- Ativo quando foi registada, independentemente da data. NULL = mês da data.
  mes_plano TEXT
);

CREATE TABLE IF NOT EXISTS Seguranca (
  id_seguranca INTEGER PRIMARY KEY AUTOINCREMENT,
  password TEXT NOT NULL
);

-- Registo de eventos (log de mutações) para sincronização P2P.
-- Cada mutação (criar/atualizar/remover) ou operação financeira (investir/resgatar/
-- transferência) gera um evento com ID monotónico. A sincronização troca apenas os
-- eventos com ID superior ao último conhecido pelo outro dispositivo.
CREATE TABLE IF NOT EXISTS Evento (
  id_evento INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('criar', 'atualizar', 'remover', 'investir', 'resgatar', 'transferencia')),
  recurso TEXT NOT NULL,
  chave TEXT,
  dados TEXT NOT NULL DEFAULT '{}',
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  -- Relógio lógico (Lamport): ordem causal total entre eventos de dispositivos
  -- diferentes. Usado para a fusão de chaves naturais (planos/mes_ano) ser
  -- determinística — independente da ordem de chegada (seq) ao servidor.
  relogio INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_percentagem_plano_mes_ano ON Percentagem_Plano(mes_ano);
CREATE INDEX IF NOT EXISTS idx_gasto_mes_ano ON Gasto(mes_ano);
CREATE INDEX IF NOT EXISTS idx_lembrete_gasto_plano ON Lembrete_Gasto(mes_ano, sigla_da_moeda);
CREATE INDEX IF NOT EXISTS idx_lembrete_rendimento_plano ON Lembrete_Rendimento(mes_ano, sigla_da_moeda);
CREATE INDEX IF NOT EXISTS idx_gasto_id_conta ON Gasto(id_conta);
CREATE INDEX IF NOT EXISTS idx_rendimento_mes_ano ON Rendimento(mes_ano);
CREATE INDEX IF NOT EXISTS idx_rendimento_id_conta ON Rendimento(id_conta);
CREATE INDEX IF NOT EXISTS idx_posicao_investimento_id_conta ON Posicao_Investimento(id_conta);
CREATE INDEX IF NOT EXISTS idx_conta_id_conta_mae ON Conta(id_conta_mae);
CREATE INDEX IF NOT EXISTS idx_movimento_id_conta ON Movimento(id_conta);
CREATE INDEX IF NOT EXISTS idx_movimento_data ON Movimento(data);
CREATE INDEX IF NOT EXISTS idx_movimento_origem ON Movimento(origem, origem_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_desafio_moeda ON Desafio(moeda);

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

-- Gasto/Rendimento criam, sincronizam e apagam o Movimento correspondente.
-- O saldo da Conta passa a ser mantido apenas pelo Movimento (fonte única de verdade),
-- que debita/credita a conta e recusa saldo insuficiente.
-- Os movimentos derivados usam `id_movimento` NEGATIVO e determinístico, fora do
-- espaço de IDs positivos dos movimentos sincronizados/criados manualmente — evita
-- colisões de IDs ao importar eventos de outros dispositivos. A paridade separa os
-- dois tipos: Gasto -> par (-id*2), Rendimento -> ímpar (-(id*2+1)).
-- Um gasto «Pendente» não tem movimento: só o cria ao passar a «Efetuado».
CREATE TRIGGER IF NOT EXISTS trg_gasto_criar_movimento AFTER INSERT ON Gasto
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

CREATE TRIGGER IF NOT EXISTS trg_gasto_sincronizar_movimento AFTER UPDATE ON Gasto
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

CREATE TRIGGER IF NOT EXISTS trg_gasto_apagar_movimento AFTER DELETE ON Gasto
BEGIN
  DELETE FROM Movimento WHERE origem = 'Gasto' AND origem_id = OLD.id_gasto;
END;

CREATE TRIGGER IF NOT EXISTS trg_rendimento_criar_movimento AFTER INSERT ON Rendimento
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

CREATE TRIGGER IF NOT EXISTS trg_rendimento_sincronizar_movimento AFTER UPDATE ON Rendimento
BEGIN
  UPDATE Movimento
     SET id_conta = NEW.id_conta,
         data = COALESCE(NEW.data, substr(NEW.mes_ano, 4, 4) || '-' || substr(NEW.mes_ano, 1, 2) || '-01'),
         descricao = NEW.descricao,
         valor = NEW.valor
   WHERE origem = 'Rendimento' AND origem_id = NEW.id_rendimento;
END;

CREATE TRIGGER IF NOT EXISTS trg_rendimento_apagar_movimento AFTER DELETE ON Rendimento
BEGIN
  DELETE FROM Movimento WHERE origem = 'Rendimento' AND origem_id = OLD.id_rendimento;
END;

-- Posições só podem pertencer a contas de investimento: tipo 'Investimento' ou
-- uma Poupança do subtipo 'Poupança Investimento'.
CREATE TRIGGER IF NOT EXISTS trg_posicao_conta_investimento_ins BEFORE INSERT ON Posicao_Investimento
BEGIN
  SELECT RAISE(ABORT, 'A conta tem de ser de investimento')
  WHERE NOT EXISTS (
    SELECT 1 FROM Conta
    WHERE id_conta = NEW.id_conta
      AND (tipo_de_conta = 'Investimento'
        OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_posicao_conta_investimento_upd BEFORE UPDATE ON Posicao_Investimento
BEGIN
  SELECT RAISE(ABORT, 'A conta tem de ser de investimento')
  WHERE NOT EXISTS (
    SELECT 1 FROM Conta
    WHERE id_conta = NEW.id_conta
      AND (tipo_de_conta = 'Investimento'
        OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento'))
  );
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
  SELECT RAISE(ABORT, 'O subtipo é obrigatório para contas Poupança')
  WHERE NEW.tipo_de_conta = 'Poupança' AND NEW.subtipo_de_conta IS NULL;
  SELECT RAISE(ABORT, 'Só contas Poupança podem ter um subtipo')
  WHERE NEW.tipo_de_conta != 'Poupança' AND NEW.subtipo_de_conta IS NOT NULL;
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
  SELECT RAISE(ABORT, 'O subtipo é obrigatório para contas Poupança')
  WHERE NEW.tipo_de_conta = 'Poupança' AND NEW.subtipo_de_conta IS NULL;
  SELECT RAISE(ABORT, 'Só contas Poupança podem ter um subtipo')
  WHERE NEW.tipo_de_conta != 'Poupança' AND NEW.subtipo_de_conta IS NOT NULL;
END;

-- Impede apagar uma conta à Ordem que ainda tenha contas Poupança associadas.
CREATE TRIGGER IF NOT EXISTS trg_conta_ordem_proteger BEFORE DELETE ON Conta
BEGIN
  SELECT RAISE(ABORT, 'Esta conta à Ordem tem contas Poupança associadas')
  WHERE OLD.tipo_de_conta = 'Ordem'
    AND EXISTS (SELECT 1 FROM Conta WHERE id_conta_mae = OLD.id_conta);
END;

-- Nota: a regra de não criar um plano com data anterior ao plano ativo é
-- aplicada no frontend (planos/inserir.vue), não na BD — um trigger aqui
-- bloquearia a fusão de planos durante a sincronização (dois dispositivos com
-- planos de meses diferentes entrariam em conflito). Os estados
-- Ativo/Anterior/Arquivado são mantidos por `atualizarEstadosPlano` (repositório).

-- Movimento: credita/debita a conta e recalcula os saldos corridos (saldo_apos).
-- O saldo_apos de cada movimento = saldo atual da conta - soma de todos os movimentos
-- + soma acumulada até esse movimento (ordem por data e, dentro do dia, por id).
-- Usa funções de janela (e não `UPDATE ... AS alias`) para sobreviver a rebuilds de schema.
CREATE TRIGGER IF NOT EXISTS trg_movimento_aplicar AFTER INSERT ON Movimento
BEGIN
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  -- "Acerto" é uma correção manual (ex.: saldo a mais) — não pode ser barrado
  -- por "Saldo insuficiente", senão a sincronização entre dispositivos fica
  -- presa quando os saldos estão desalinhados.
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE NEW.valor < 0
    AND NEW.tipo_operacao != 'Acerto'
    AND (SELECT valor FROM Conta WHERE id_conta = NEW.id_conta) < -NEW.valor;
  UPDATE Conta SET valor = valor + NEW.valor WHERE id_conta = NEW.id_conta;
  UPDATE Movimento
     SET saldo_apos = (
       SELECT s.saldo FROM (
         SELECT mv.id_movimento,
                (SELECT valor FROM Conta WHERE id_conta = NEW.id_conta)
                - SUM(mv.valor) OVER (PARTITION BY mv.id_conta)
                + SUM(mv.valor) OVER (
                    PARTITION BY mv.id_conta
                    ORDER BY mv.data, mv.id_movimento
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                  ) AS saldo
         FROM Movimento mv
         WHERE mv.id_conta = NEW.id_conta
       ) AS s
       WHERE s.id_movimento = Movimento.id_movimento
     )
   WHERE id_conta = NEW.id_conta;
END;

CREATE TRIGGER IF NOT EXISTS trg_movimento_reverter AFTER DELETE ON Movimento
BEGIN
  UPDATE Conta SET valor = valor - OLD.valor WHERE id_conta = OLD.id_conta;
  UPDATE Movimento
     SET saldo_apos = (
       SELECT s.saldo FROM (
         SELECT mv.id_movimento,
                (SELECT valor FROM Conta WHERE id_conta = OLD.id_conta)
                - SUM(mv.valor) OVER (PARTITION BY mv.id_conta)
                + SUM(mv.valor) OVER (
                    PARTITION BY mv.id_conta
                    ORDER BY mv.data, mv.id_movimento
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                  ) AS saldo
         FROM Movimento mv
         WHERE mv.id_conta = OLD.id_conta
       ) AS s
       WHERE s.id_movimento = Movimento.id_movimento
     )
   WHERE id_conta = OLD.id_conta;
END;

CREATE TRIGGER IF NOT EXISTS trg_movimento_reajustar AFTER UPDATE ON Movimento
BEGIN
  UPDATE Conta SET valor = valor - OLD.valor WHERE id_conta = OLD.id_conta;
  SELECT RAISE(ABORT, 'Conta não encontrada')
  WHERE NOT EXISTS (SELECT 1 FROM Conta WHERE id_conta = NEW.id_conta);
  -- "Acerto" é uma correção manual — não pode ser barrado por "Saldo insuficiente".
  SELECT RAISE(ABORT, 'Saldo insuficiente')
  WHERE NEW.valor < 0
    AND NEW.tipo_operacao != 'Acerto'
    AND (SELECT valor FROM Conta WHERE id_conta = NEW.id_conta) < -NEW.valor;
  UPDATE Conta SET valor = valor + NEW.valor WHERE id_conta = NEW.id_conta;
  UPDATE Movimento
     SET saldo_apos = (
       SELECT s.saldo FROM (
         SELECT mv.id_movimento,
                (SELECT valor FROM Conta WHERE id_conta = OLD.id_conta)
                - SUM(mv.valor) OVER (PARTITION BY mv.id_conta)
                + SUM(mv.valor) OVER (
                    PARTITION BY mv.id_conta
                    ORDER BY mv.data, mv.id_movimento
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                  ) AS saldo
         FROM Movimento mv
         WHERE mv.id_conta = OLD.id_conta
       ) AS s
       WHERE s.id_movimento = Movimento.id_movimento
     )
   WHERE id_conta = OLD.id_conta;
  UPDATE Movimento
     SET saldo_apos = (
       SELECT s.saldo FROM (
         SELECT mv.id_movimento,
                (SELECT valor FROM Conta WHERE id_conta = NEW.id_conta)
                - SUM(mv.valor) OVER (PARTITION BY mv.id_conta)
                + SUM(mv.valor) OVER (
                    PARTITION BY mv.id_conta
                    ORDER BY mv.data, mv.id_movimento
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                  ) AS saldo
         FROM Movimento mv
         WHERE mv.id_conta = NEW.id_conta
       ) AS s
       WHERE s.id_movimento = Movimento.id_movimento
     )
   WHERE id_conta = NEW.id_conta AND NEW.id_conta != OLD.id_conta;
END;

-- Apagar um movimento de investimento reverte também o `valor_investido`
-- (o saldo líquido já é revertido pelo `trg_movimento_reverter`).
CREATE TRIGGER IF NOT EXISTS trg_movimento_investimento_reverter AFTER DELETE ON Movimento
WHEN OLD.origem_investimento = 1
BEGIN
  UPDATE Conta SET valor_investido = valor_investido + OLD.valor WHERE id_conta = OLD.id_conta;
END;

-- Os triggers que mantêm `Conta.atualizado_em` são criados em `migrarPoupancaPlano`
-- (app/db/migracoes.ts), depois de garantir a coluna: este ficheiro também é
-- reaplicado a bases antigas que ainda não a têm.
