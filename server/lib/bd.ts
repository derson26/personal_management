/**
 * Base de dados do servidor (contas, sessões, espaços, membros e convites).
 *
 * - Com `DATABASE_URL` (produção, ex.: Neon): Postgres via `pg`.
 * - Sem ela (desenvolvimento/testes): PGlite (Postgres em WASM) guardado em
 *   `.data/pglite` (ou `PM_DATA_DIR`). O SQL é o mesmo nos dois casos.
 *
 * Os testes injetam um executor próprio com `definirBd()`.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import {
  cifrarDados,
  contextoAudio,
  contextoConfig,
  contextoMensagem,
  decifrarDados,
  impressaoAtual,
  type ContextoCifra,
} from './cifra-dados'

export type Linha = Record<string, unknown>
export type Consulta = (sql: string, params?: unknown[]) => Promise<{ rows: Linha[] }>
export type ExecutorPg = {
  consulta: Consulta
  transacao<T>(fn: (consulta: Consulta) => Promise<T>): Promise<T>
}

/**
 * Emails que são sempre admin (variável `PM_ADMIN_EMAILS`, separados por
 * vírgulas). Serve para criar o primeiro admin; os seguintes são nomeados na
 * página /admin.
 */
export function emailsAdmin(): string[] {
  return (process.env.PM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
}

let executor: ExecutorPg | null = null
let pronto: Promise<void> | null = null

/**
 * Erros de ligação ao Postgres (ligação fechada pelo servidor, rede, ...): o
 * Neon fecha as ligações paradas e a primeira consulta a seguir falha com
 * «Connection terminated unexpectedly». Nestes casos vale a pena tentar outra vez.
 */
export function ehErroDeLigacao(erro: unknown): boolean {
  const e = erro as { code?: string; message?: string } | null
  const codigo = String(e?.code ?? '')
  if (['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', '57P01', '57P02', '57P03', '08000', '08003', '08006', '08001', '08004'].includes(codigo)) {
    return true
  }
  return /connection terminated|connection (was )?closed|terminating connection|server closed the connection|timeout exceeded when trying to connect|client has encountered a connection error|socket hang up|read ECONNRESET/i.test(
    String(e?.message ?? ''),
  )
}

/** O mínimo do `Pool` do `pg` que o executor usa (os testes passam um falso). */
export type PoolPg = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Linha[] }>
  connect(): Promise<{
    query(sql: string, params?: unknown[]): Promise<{ rows: Linha[] }>
    release(destruir?: boolean | Error): void
  }>
}

/**
 * Executor sobre um pool do `pg`, com uma nova tentativa quando a ligação falha:
 * - consultas soltas: repetidas uma vez (as que escrevem usam verificação de
 *   versão, por isso repetir não duplica nada);
 * - transações: repetidas só se a falha foi antes do COMMIT (o ROLLBACK, ou a
 *   ligação que caiu, desfaz tudo); a ligação estragada é destruída, não volta
 *   ao pool.
 */
export function executorSobrePool(pool: PoolPg, tentativas = 2): ExecutorPg {
  async function comTentativas<T>(fn: () => Promise<T>, podeRepetir: (erro: unknown) => boolean): Promise<T> {
    for (let i = 1; ; i++) {
      try {
        return await fn()
      } catch (erro) {
        if (i >= tentativas || !ehErroDeLigacao(erro) || !podeRepetir(erro)) throw erro
        console.warn(`[bd] ligação ao Postgres falhou (${(erro as Error).message}); nova tentativa.`)
      }
    }
  }
  return {
    consulta: (sql, params) => comTentativas(() => pool.query(sql, params), () => true),
    transacao(fn) {
      let commitEnviado = false
      return comTentativas(
        async () => {
          commitEnviado = false
          const cliente = await pool.connect()
          let estragado: Error | undefined
          try {
            await cliente.query('BEGIN')
            const resultado = await fn((sql, params) => cliente.query(sql, params))
            commitEnviado = true
            await cliente.query('COMMIT')
            return resultado
          } catch (erro) {
            if (ehErroDeLigacao(erro)) estragado = erro as Error
            else await cliente.query('ROLLBACK').catch(() => {})
            throw erro
          } finally {
            cliente.release(estragado)
          }
        },
        // Depois de enviar o COMMIT não se sabe se ficou gravado: não repete.
        () => !commitEnviado,
      )
    },
  }
}

function executorPostgres(url: string): ExecutorPg {
  const pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 5,
    // O Neon fecha as ligações paradas: não as guardar muito tempo e manter o TCP vivo.
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    connectionTimeoutMillis: 15_000,
  })
  // Sem este handler, uma ligação parada fechada pelo servidor faz cair o processo
  // (o Render responde 502 e a app mostra «Ocorreu um erro inesperado.»).
  pool.on('error', (erro) => console.error('[bd] ligação parada do Postgres fechada:', erro.message))
  return executorSobrePool(pool as unknown as PoolPg)
}

/** Executor sobre o PGlite (memória quando `pasta` é omitida). */
export async function executorPglite(pasta?: string): Promise<ExecutorPg> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (pasta) mkdirSync(pasta, { recursive: true })
  const db = pasta ? new PGlite(pasta) : new PGlite()
  return {
    consulta: (sql, params) => db.query(sql, params) as Promise<{ rows: Linha[] }>,
    transacao: (fn) =>
      db.transaction((tx) => fn((sql, params) => tx.query(sql, params) as Promise<{ rows: Linha[] }>)),
  }
}

/** Injeta o executor (testes). Reinicia a preparação do schema. */
export function definirBd(novo: ExecutorPg): void {
  executor = novo
  pronto = null
}

let aCriar: Promise<ExecutorPg> | null = null

async function obterExecutor(): Promise<ExecutorPg> {
  if (executor) return executor
  aCriar ??= (async () => {
    const url = process.env.DATABASE_URL
    const novo = url
      ? executorPostgres(url)
      : await executorPglite(join(process.env.PM_DATA_DIR || join(process.cwd(), '.data'), 'pglite'))
    executor = novo
    return novo
  })()
  return aCriar
}

/** Cria as tabelas (idempotente). */
async function prepararSchema(bd: ExecutorPg): Promise<void> {
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS utilizadores (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      nome TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS sessoes (
      id BIGSERIAL PRIMARY KEY,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      dispositivo TEXT NOT NULL DEFAULT '',
      browser TEXT NOT NULL DEFAULT '',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      visto_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      expira_em TIMESTAMPTZ NOT NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS espacos (
      id BIGSERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      criado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL,
      versao BIGINT NOT NULL DEFAULT 0,
      dados BYTEA,
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      atualizado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS membros (
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      papel TEXT NOT NULL CHECK (papel IN ('dono', 'membro')),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (id_espaco, id_utilizador)
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS convites (
      id BIGSERIAL PRIMARY KEY,
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      criado_por BIGINT REFERENCES utilizadores(id) ON DELETE SET NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      expira_em TIMESTAMPTZ NOT NULL
    )`)
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS espacos_backups (
      id BIGSERIAL PRIMARY KEY,
      id_espaco BIGINT NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
      versao BIGINT NOT NULL,
      dados BYTEA NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  // Recuperação da password por email: só o SHA-256 do token, válido 30 min, um uso.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS recuperacoes_password (
      id BIGSERIAL PRIMARY KEY,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expira_em TIMESTAMPTZ NOT NULL,
      usado_em TIMESTAMPTZ,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta(
    'CREATE INDEX IF NOT EXISTS recuperacoes_utilizador ON recuperacoes_password (id_utilizador, criado_em)',
  )
  // Código de 6 dígitos enviado por email para definir uma nova password com a
  // sessão iniciada (quem não se lembra da password atual). Só o hash.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS codigos_password (
      id BIGSERIAL PRIMARY KEY,
      id_utilizador BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      codigo_hash TEXT NOT NULL,
      tentativas INTEGER NOT NULL DEFAULT 0,
      expira_em TIMESTAMPTZ NOT NULL,
      usado_em TIMESTAMPTZ,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta('CREATE INDEX IF NOT EXISTS codigos_password_utilizador ON codigos_password (id_utilizador, criado_em)')
  // Contas por criar: o email ainda está por confirmar (só hashes do pedido e do código).
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS registos_pendentes (
      id BIGSERIAL PRIMARY KEY,
      pedido_hash TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      nome TEXT NOT NULL,
      codigo_hash TEXT NOT NULL,
      tentativas INTEGER NOT NULL DEFAULT 0,
      expira_em TIMESTAMPTZ NOT NULL,
      confirmado_em TIMESTAMPTZ,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta('CREATE INDEX IF NOT EXISTS registos_pendentes_email ON registos_pendentes (email, criado_em)')
  // Papel da conta na app (admin/user) e password temporária (dada por um admin).
  await bd.consulta(
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS papel TEXT NOT NULL DEFAULT 'user' CHECK (papel IN ('admin', 'user'))`,
  )
  await bd.consulta(
    'ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS password_temporaria BOOLEAN NOT NULL DEFAULT false',
  )
  // Último espaço escolhido pela conta: é o que abre ao entrar noutro dispositivo.
  await bd.consulta(
    'ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS id_espaco_atual BIGINT REFERENCES espacos(id) ON DELETE SET NULL',
  )
  // Sistema operativo de cada sessão (detetado pelo user-agent), para /admin.
  await bd.consulta(`ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS sistema TEXT NOT NULL DEFAULT ''`)
  // Sessões antigas: o nome do dispositivo era o sistema detetado, se não foi mudado.
  await bd.consulta(
    `UPDATE sessoes SET sistema = dispositivo
      WHERE sistema = '' AND dispositivo IN ('Android', 'iPhone/iPad', 'Windows', 'Mac', 'Linux')`,
  )
  // Messenger interno (`mensagens.ts`): `texto` cifrado, NULL quando apagado para todos.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS mensagens (
      id BIGSERIAL PRIMARY KEY,
      id_remetente BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      id_destinatario BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      id_difusao UUID,
      texto BYTEA,
      oculta_remetente BOOLEAN NOT NULL DEFAULT false,
      oculta_destinatario BOOLEAN NOT NULL DEFAULT false,
      criada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      lida_em TIMESTAMPTZ
    )`)
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_remetente ON mensagens (id_remetente, id_destinatario, id)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_destinatario ON mensagens (id_destinatario, id_remetente, id)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_por_ler ON mensagens (id_destinatario) WHERE lida_em IS NULL')
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_difusao ON mensagens (id_difusao) WHERE id_difusao IS NOT NULL')
  // Som das mensagens de voz, cifrado: um por envio, partilhado pelos destinatários.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS mensagens_audio (
      id UUID PRIMARY KEY,
      id_remetente BIGINT NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      dados BYTEA NOT NULL,
      tipo TEXT NOT NULL,
      duracao_ms INTEGER NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta(
    'ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS id_audio UUID REFERENCES mensagens_audio(id) ON DELETE SET NULL',
  )
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_audio_remetente ON mensagens_audio (id_remetente)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS mensagens_id_audio ON mensagens (id_audio) WHERE id_audio IS NOT NULL')
  // Chamada de voz (`chamadas.ts`): duração em ms, 0 se não foi atendida; NULL nas mensagens.
  await bd.consulta('ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS chamada_ms INTEGER')
  // Notificações push (`notificacoes.ts`): um dispositivo por sessão, apagado com ela.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS subscricoes_push (
      endpoint TEXT PRIMARY KEY,
      id_sessao BIGINT NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      lingua TEXT NOT NULL DEFAULT 'pt',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta('CREATE INDEX IF NOT EXISTS subscricoes_push_sessao ON subscricoes_push (id_sessao)')
  // App Android (`avisos-nativos.ts`): o registo do telemóvel, também apagado com a sessão.
  await bd.consulta(`
    CREATE TABLE IF NOT EXISTS dispositivos_nativos (
      token TEXT PRIMARY KEY,
      id_sessao BIGINT NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
      lingua TEXT NOT NULL DEFAULT 'pt',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  await bd.consulta('CREATE INDEX IF NOT EXISTS dispositivos_nativos_sessao ON dispositivos_nativos (id_sessao)')
  // Valores do próprio servidor (ex.: chaves das notificações), cifrados.
  await bd.consulta('CREATE TABLE IF NOT EXISTS config_servidor (chave TEXT PRIMARY KEY, valor BYTEA NOT NULL)')
  // Primeiro(s) admin(s): os emails em PM_ADMIN_EMAILS passam a admin ao arrancar.
  const admins = emailsAdmin()
  if (admins.length) {
    await bd.consulta(`UPDATE utilizadores SET papel = 'admin' WHERE email = ANY($1::text[])`, [admins])
  }
  await bd.consulta('CREATE INDEX IF NOT EXISTS sessoes_utilizador ON sessoes (id_utilizador)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS membros_utilizador ON membros (id_utilizador)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS convites_email ON convites (email)')
  await bd.consulta('CREATE INDEX IF NOT EXISTS backups_espaco ON espacos_backups (id_espaco, criado_em)')
  await cifrarDadosPendentes(bd)
}

/**
 * Com `PM_CHAVE_DADOS` definida, cifra os dados que ainda estão em claro (ou
 * cifrados com uma chave anterior) nos espaços, nos backups e nas mensagens. Uma linha de cada
 * vez; a versão do espaço não muda (o conteúdo é o mesmo). Uma linha que não se
 * consiga decifrar fica como está (e fica no registo do servidor).
 */
export async function cifrarDadosPendentes(bd: ExecutorPg): Promise<number> {
  const impressao = impressaoAtual()
  if (!impressao) return 0
  const pendente = `dados IS NOT NULL AND (substring(dados from 1 for 4) <> $1 OR substring(dados from 5 for 4) <> $2)`
  const params = [Buffer.from('PMC1'), impressao]
  let n = 0
  for (const tabela of ['espacos', 'espacos_backups'] as const) {
    const idEspaco = tabela === 'espacos' ? 'id' : 'id_espaco'
    const { rows } = await bd.consulta(`SELECT id, ${idEspaco} AS id_espaco, versao FROM ${tabela} WHERE ${pendente}`, params)
    for (const linha of rows) {
      try {
        const { rows: r } = await bd.consulta(`SELECT dados FROM ${tabela} WHERE id = $1`, [linha.id])
        const atual = new Uint8Array(r[0]!.dados as Uint8Array)
        const espaco = Number(linha.id_espaco)
        const cifrado = cifrarDados(decifrarDados(atual, espaco), espaco)
        await bd.consulta(`UPDATE ${tabela} SET dados = $1 WHERE id = $2 AND versao = $3`, [cifrado, linha.id, linha.versao])
        n++
      } catch (erro) {
        console.error(`[cifra] não foi possível cifrar ${tabela} ${String(linha.id)}:`, (erro as Error).message)
      }
    }
  }
  const { rows: mensagens } = await bd.consulta(
    `SELECT id, id_remetente, id_destinatario, texto FROM mensagens WHERE ${pendente.replaceAll('dados', 'texto')}`,
    params,
  )
  for (const m of mensagens) {
    try {
      const contexto = contextoMensagem(Number(m.id_remetente), Number(m.id_destinatario))
      const cifrado = cifrarDados(decifrarDados(new Uint8Array(m.texto as Uint8Array), contexto), contexto)
      await bd.consulta('UPDATE mensagens SET texto = $1 WHERE id = $2 AND texto IS NOT NULL', [cifrado, m.id])
      n++
    } catch (erro) {
      console.error(`[cifra] não foi possível cifrar a mensagem ${String(m.id)}:`, (erro as Error).message)
    }
  }
  // Sons das mensagens de voz e valores do servidor (um de cada vez: os sons podem ser grandes).
  const outros: { tabela: string; id: string; coluna: string; contexto: (id: string) => ContextoCifra }[] = [
    { tabela: 'mensagens_audio', id: 'id', coluna: 'dados', contexto: contextoAudio },
    { tabela: 'config_servidor', id: 'chave', coluna: 'valor', contexto: contextoConfig },
  ]
  for (const { tabela, id, coluna, contexto } of outros) {
    const { rows } = await bd.consulta(
      `SELECT ${id} AS id FROM ${tabela} WHERE ${pendente.replaceAll('dados', coluna)}`,
      params,
    )
    for (const linha of rows) {
      const chave = String(linha.id)
      try {
        const { rows: r } = await bd.consulta(`SELECT ${coluna} AS dados FROM ${tabela} WHERE ${id} = $1`, [chave])
        if (!r[0]) continue
        const claro = decifrarDados(new Uint8Array(r[0].dados as Uint8Array), contexto(chave))
        await bd.consulta(`UPDATE ${tabela} SET ${coluna} = $1 WHERE ${id} = $2`, [cifrarDados(claro, contexto(chave)), chave])
        n++
      } catch (erro) {
        console.error(`[cifra] não foi possível cifrar ${tabela} ${chave}:`, (erro as Error).message)
      }
    }
  }
  if (n) console.info(`[cifra] ${n} registo(s) cifrado(s) com a chave atual.`)
  return n
}

/** Executor pronto a usar (schema criado). */
export async function bd(): Promise<ExecutorPg> {
  const ex = await obterExecutor()
  pronto ??= prepararSchema(ex).catch((erro) => {
    pronto = null
    throw erro
  })
  await pronto
  return ex
}
