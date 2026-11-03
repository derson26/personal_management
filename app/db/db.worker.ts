import initSqlJs from 'sql.js'
import type { Database, SqlJsStatic } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { SCHEMA_SQL } from './schema'
import { criarContextoSqlJs } from './contexto-sqljs'
import {
  configRecurso,
  criarRecurso,
  listarRecurso,
  obterRecurso,
  atualizarRecurso,
  removerRecurso,
  ErroRecurso,
  type ContextoBD,
  type Linha,
} from './repositorio'
import { investir, resgatar, transferencia, anularTransferencia } from './operacoes'
import { aplicarEventos, reconstruirHistorico } from './sincronizacao'
import { definirBaseIds, ESPACAMENTO } from './ids'
import {
  gerarChaveSyncHex,
  ehChaveSyncValida,
  cifrarTexto,
  decifrarTexto,
} from './chave-sync'
import {
  gerarParChaves,
  exportarChavePublica,
  exportarChavePrivada,
  importarChavePrivada,
  importarChavePublica,
  cifrarChaveSync,
  decifrarChaveSync,
} from './chave-dispositivo'
import {
  desencriptarComPin,
  desencriptarComRecuperacao,
  desencriptarComMk,
  encriptarComChave,
  encriptarComPin,
  reaplicarPin,
  verificarPin,
  estaEncriptado,
  precisaMigrar,
  ehPinValido,
} from './cifra'
import { guardarMk, obterMk, limparMk } from './sessao'
import { migrarMovimento, migrarTriggerAcerto } from './migracoes'
import { OpfsStorage, type Storage } from './storage'

const NOME_FICHEIRO = 'pm.db'
const NOME_BACKUP = 'pm.backup.db' // legado: primeiro snapshot (migra para o esquema rotativo)
const PREFIXO_BACKUP = 'pm.backup.'
const MAX_BACKUPS = 5
const NOME_HISTORICO = 'pm.historico.json'
const NOME_SYNC = 'pm.sync'

// Armazenamento direto no OPFS do browser (o worker usa `createSyncAccessHandle`).
const storage: Storage = new OpfsStorage()

/** Registo de um evento de backup/restauro automático. */
type EventoHistorico = { tipo: 'backup' | 'restauro'; data: string }

async function lerHistorico(): Promise<EventoHistorico[]> {
  const blob = await storage.ler(NOME_HISTORICO)
  if (!blob) return []
  try {
    const dados = JSON.parse(new TextDecoder().decode(blob))
    return Array.isArray(dados) ? (dados as EventoHistorico[]) : []
  } catch {
    return []
  }
}

async function registarHistorico(tipo: EventoHistorico['tipo']): Promise<void> {
  const historico = await lerHistorico()
  historico.push({ tipo, data: new Date().toISOString() })
  // Mantém apenas os últimos 50 eventos.
  const texto = JSON.stringify(historico.slice(-50))
  await storage.gravar(NOME_HISTORICO, new TextEncoder().encode(texto))
}

let sqlPromise: Promise<SqlJsStatic> | null = null
let db: Database | null = null
let chave: CryptoKey | null = null // chave-mestre (MK) depois de desbloquear
let blobAtual: Uint8Array | null = null // blob encriptado atual (cabeçalho + ciphertext)
let inicializarPromise: Promise<void> | null = null
let fila: Promise<void> = Promise.resolve()
let offsetIds = 0 // offset de IDs deste dispositivo (evita colisões entre dispositivos)
let backupTimer: ReturnType<typeof setTimeout> | null = null
let sujo = false // há escritas ainda não persistidas no OPFS
let persistirTimer: ReturnType<typeof setTimeout> | null = null

// As mutações são persistidas em lote (debounce), em vez de a cada escrita fazer
// `db.export()` + encriptação whole-file + escrita no OPFS — que era O(n) por
// operação e dominava a latência. O debounce agrega escritas rápidas e liberta a
// UI imediatamente; operações explícitas (salvar/restaurar/bloquear/...) forçam.
const ATRASO_PERSISTIR_MS = 250

/** Inicializa o sql.js exatamente uma vez (partilha a promise para evitar race). */
function obterSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs({ locateFile: () => wasmUrl })
  return sqlPromise
}

/** Inicializa a BD: carrega do OPFS ou cria uma nova com o schema (uma única vez). */
async function inicializar(): Promise<void> {
  inicializarPromise ??= inicializarImpl()
  await inicializarPromise
}

async function inicializarImpl(): Promise<void> {
  const sql = await obterSql()
  const blob = await storage.ler(NOME_FICHEIRO)
  if (blob && estaEncriptado(blob)) {
    // Ficheiro encriptado: guarda o blob e aguarda o desbloqueio (db fica null).
    blobAtual = blob
  } else if (blob) {
    if (!carregarBlob(sql, blob)) {
      // BD principal corrompida: tenta restaurar do snapshot mais recente.
      let restaurado = false
      for (const nome of await listarSnapshots()) {
        const backup = await storage.ler(nome)
        if (backup && carregarBlob(sql, backup)) {
          registarHistorico('restauro').catch(() => {})
          restaurado = true
          break
        }
      }
      if (!restaurado) criarNovaBase(sql)
    }
  } else {
    // Sem ficheiro principal mas com snapshots (ex.: perdeu-se o ficheiro):
    // recupera do snapshot mais recente em vez de começar com uma BD vazia.
    for (const nome of await listarSnapshots()) {
      const backup = await storage.ler(nome)
      if (!backup) continue
      if (estaEncriptado(backup)) {
        blobAtual = backup
        await storage.gravar(NOME_FICHEIRO, backup)
        registarHistorico('restauro').catch(() => {})
        return
      }
      if (carregarBlob(sql, backup)) {
        await storage.gravar(NOME_FICHEIRO, backup)
        registarHistorico('restauro').catch(() => {})
        return
      }
    }
    criarNovaBase(sql)
  }
}

/** Carrega um blob SQLite; devolve false se estiver corrompido. */
function carregarBlob(sql: SqlJsStatic, blob: Uint8Array): boolean {
  try {
    db = new sql.Database(blob)
    garantirSchemaSync(db)
    db.run('PRAGMA foreign_keys = ON')
    return true
  } catch {
    db = null
    return false
  }
}

/** Cria uma base de dados nova e vazia (com o offset de IDs). */
function criarNovaBase(sql: SqlJsStatic): void {
  db = new sql.Database()
  db.run(SCHEMA_SQL)
  definirBaseIds(criarContextoSqlJs(db), offsetIds)
  db.run('PRAGMA foreign_keys = ON')
}

/** Exporta a BD e reativa a FK (o `export()` fecha/reabre a ligação, perdendo-a). */
function exportarDb(): Uint8Array {
  const bytes = db!.export()
  db!.run('PRAGMA foreign_keys = ON')
  return bytes
}

/**
 * Devolve os snapshots de backup existentes, do mais recente para o mais antigo
 * (inclui o legado `pm.backup.db` como o mais antigo, se ainda existir).
 */
async function listarSnapshots(): Promise<string[]> {
  const nomes = await storage.listar(PREFIXO_BACKUP)
  const comTimestamp = nomes
    .filter((nome) => /^pm\.backup\.\d+\.db$/.test(nome))
    .sort(
      (a, b) =>
        Number(b.slice(PREFIXO_BACKUP.length, -3)) - Number(a.slice(PREFIXO_BACKUP.length, -3)),
    )
  if (nomes.includes(NOME_BACKUP)) comTimestamp.push(NOME_BACKUP)
  return comTimestamp
}

/**
 * Copia a BD persistida para um snapshot de backup automático (rotação: mantém
 * apenas os últimos `MAX_BACKUPS`). O snapshot é uma cópia do ficheiro já
 * persistido (cru ou encriptado, conforme o estado da BD).
 */
async function fazerBackupImpl(): Promise<void> {
  const blob = await storage.ler(NOME_FICHEIRO)
  if (!blob) return
  await storage.gravar(`${PREFIXO_BACKUP}${Date.now()}.db`, blob)
  // Podagem: apaga os snapshots mais antigos além do limite.
  const snapshots = await listarSnapshots()
  for (const nome of snapshots.slice(MAX_BACKUPS)) {
    await storage.apagar(nome)
  }
  await registarHistorico('backup')
}

/** Agenda um backup (debounced) após uma mutação — snapshot em segundo plano. */
function agendarBackup(): void {
  if (backupTimer) clearTimeout(backupTimer)
  backupTimer = setTimeout(() => {
    backupTimer = null
    fazerBackupImpl().catch(() => {})
  }, 1000)
}

async function persistirAgora(): Promise<void> {
  if (persistirTimer) {
    clearTimeout(persistirTimer)
    persistirTimer = null
  }
  const bytes = exportarDb()
  if (chave && blobAtual) {
    blobAtual = await encriptarComChave(blobAtual, chave, bytes)
    await storage.gravar(NOME_FICHEIRO, blobAtual)
  } else {
    await storage.gravar(NOME_FICHEIRO, bytes)
  }
  sujo = false
  // Cópia de segurança em segundo plano após cada mutação (insert/update/delete).
  agendarBackup()
}

/** Mensagens recebidas e ainda não processadas (inclui a que está a correr). */
let pendentes = 0

/**
 * Confirma uma escrita do utilizador: grava já no OPFS antes de responder, para
 * a alteração não se perder se a app for fechada logo a seguir. Numa rajada de
 * mensagens (outras já na fila), adia para a última — que grava tudo de uma vez.
 * Uma falha a gravar não desfaz a alteração em memória: volta a tentar depois.
 */
async function confirmarEscrita(): Promise<void> {
  if (pendentes > 1) {
    marcarSujo()
    return
  }
  try {
    await persistirAgora()
  } catch {
    marcarSujo()
  }
}

/** Marca a BD como "suja" e agenda a persistência (debounce) para daqui a pouco. */
function marcarSujo(): void {
  sujo = true
  if (persistirTimer) clearTimeout(persistirTimer)
  persistirTimer = setTimeout(() => {
    persistirTimer = null
    // Enfileira a persistência na mesma fila das mensagens para não correr em
    // paralelo com uma operação que esteja a usar `db` (evita corridas no export).
    fila = fila.then(() => persistirAgora()).catch(() => {})
  }, ATRASO_PERSISTIR_MS)
}

/** Lê a chave de sincronização (hex). Devolve null se ainda não existir. */
async function lerChaveSync(): Promise<string | null> {
  const blob = await storage.ler(NOME_SYNC)
  if (!blob) return null
  const conteudo = new TextDecoder().decode(blob)
  // Sem PIN a chave fica em claro (hex); com PIN fica cifrada com a MK.
  if (ehChaveSyncValida(conteudo)) return conteudo
  if (!chave) throw new ErroRecurso('Base de dados bloqueada. Desbloqueia primeiro.')
  return decifrarTexto(chave, conteudo)
}

/** Persiste a chave de sincronização (cifrada com a MK quando existe PIN). */
async function gravarChaveSync(hex: string): Promise<void> {
  const conteudo = chave ? await cifrarTexto(chave, hex) : hex
  await storage.gravar(NOME_SYNC, new TextEncoder().encode(conteudo))
}

// --- par de chaves RSA do dispositivo (partilha automática da chave) ---------

const NOME_CHAVE_PRIVADA = 'pm.chave-dispositivo'
const NOME_CHAVE_PUBLICA = 'pm.chave-dispositivo-pub'

/** Lê (ou gera e persiste) a chave privada RSA do dispositivo. */
async function obterChavePrivada(): Promise<CryptoKey> {
  const blob = await storage.ler(NOME_CHAVE_PRIVADA)
  if (blob) {
    try {
      return await importarChavePrivada(new TextDecoder().decode(blob))
    } catch {
      // chave corrompida: regenera abaixo
    }
  }
  const par = await gerarParChaves()
  await storage.gravar(NOME_CHAVE_PRIVADA, new TextEncoder().encode(await exportarChavePrivada(par.privateKey)))
  await storage.gravar(NOME_CHAVE_PUBLICA, new TextEncoder().encode(await exportarChavePublica(par.publicKey)))
  return par.privateKey
}

/** Devolve a chave pública RSA (SPKI, base64), gerando o par se necessário. */
async function obterChavePublicaLocal(): Promise<string> {
  const blob = await storage.ler(NOME_CHAVE_PUBLICA)
  if (blob) return new TextDecoder().decode(blob)
  await obterChavePrivada()
  const novo = await storage.ler(NOME_CHAVE_PUBLICA)
  return new TextDecoder().decode(novo!)
}

/** Regista um evento de mutação na tabela `Evento` (para sincronização P2P). */
function registarEvento(
  ctx: ContextoBD,
  tipo: string,
  recurso: string,
  chave: string | null,
  dados: Record<string, unknown>,
): void {
  // IDs globais únicos: offset deste dispositivo + sequência local. Não usa
  // AUTOINCREMENT para permitir guardar também eventos encaminhados de outros
  // dispositivos (com o respetivo id_evento original).
  const maxProprio = Number(
    ctx.consultar(
      'SELECT COALESCE(MAX(id_evento), ?) AS m FROM Evento WHERE id_evento > ? AND id_evento <= ?',
      [offsetIds, offsetIds, offsetIds + ESPACAMENTO],
    )[0]?.m ?? offsetIds,
  )
  const idEvento = maxProprio + 1
  // Relógio lógico (Lamport): máximo relógio já visto (incluindo eventos
  // encaminhados de outros dispositivos) + 1. Garante ordem causal total e
  // determinística entre dispositivos.
  const maxRelogio = Number(
    ctx.consultar('SELECT COALESCE(MAX(relogio), 0) AS m FROM Evento')[0]?.m ?? 0,
  )
  const relogio = maxRelogio + 1
  ctx.executar(
    'INSERT INTO Evento (id_evento, tipo, recurso, chave, dados, relogio) VALUES (?, ?, ?, ?, ?, ?)',
    [idEvento, tipo, recurso, chave, JSON.stringify(dados), relogio],
  )
}

/** Migração: garante que a tabela de eventos existe em bases de dados antigas. */
function garantirSchemaSync(db: Database): void {
  migrarMovimento(db, SCHEMA_SQL)
  migrarTriggerAcerto(db, SCHEMA_SQL)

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

/** Cabeçalho de ficheiro SQLite: "SQLite format 3\0" (16 bytes). */
function ehSqlite(bytes: Uint8Array): boolean {
  const magico = 'SQLite format 3\u0000'
  if (bytes.length < magico.length) return false
  for (let i = 0; i < magico.length; i += 1) {
    if (bytes[i] !== magico.charCodeAt(i)) return false
  }
  return true
}

/** Confirma que os bytes são uma cópia desta app (tem as tabelas esperadas). */
function validarBackup(bytes: Uint8Array, sql: SqlJsStatic): void {
  if (!ehSqlite(bytes)) {
    throw new ErroRecurso('O ficheiro não é uma base de dados SQLite válida.')
  }
  const temporaria = new sql.Database(bytes)
  try {
    const tabelas = criarContextoSqlJs(temporaria)
      .consultar("SELECT name FROM sqlite_master WHERE type = 'table'")
      .map((linha) => linha.name)
    if (!tabelas.includes('Conta') || !tabelas.includes('Movimento')) {
      throw new ErroRecurso('O ficheiro não parece ser uma cópia desta app (tabelas em falta).')
    }
  } finally {
    temporaria.close()
  }
}

type Mensagem =
  | { tipo: 'listar'; recurso: string; filtros?: Record<string, unknown>; id: number }
  | { tipo: 'obter'; recurso: string; chave: string | number; id: number }
  | { tipo: 'criar'; recurso: string; corpo: Record<string, unknown>; id: number }
  | { tipo: 'atualizar'; recurso: string; chave: string | number; corpo: Record<string, unknown>; id: number }
  | { tipo: 'remover'; recurso: string; chave: string | number; id: number }
  | { tipo: 'query'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'exec'; sql: string; params?: unknown[]; id: number }
  | { tipo: 'salvar'; id: number }
  | { tipo: 'investir'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'resgatar'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'transferencia'; corpo: Record<string, unknown>; id: number }
  | { tipo: 'anular-transferencia'; idMovimento: number; id: number }
  | { tipo: 'exportar'; id: number }
  | { tipo: 'restaurar'; bytes: Uint8Array; id: number }
  | { tipo: 'apagar'; id: number }
  | { tipo: 'estado'; id: number }
  | { tipo: 'desbloquear'; password: string; id: number }
  | { tipo: 'definir-password'; password: string; id: number }
  | { tipo: 'alterar-password'; passwordAtual: string; passwordNova: string; id: number }
  | { tipo: 'remover-password'; passwordAtual: string; id: number }
  | { tipo: 'bloquear'; id: number }
  | { tipo: 'recuperar'; chaveRecuperacao: string; id: number }
  | { tipo: 'definir-pin-novo'; password: string; id: number }
  | { tipo: 'listar-eventos'; depoisDe: number; proprios?: boolean; id: number }
  | { tipo: 'aplicar-eventos'; eventos: Linha[]; id: number }
  | { tipo: 'reconstruir-historico'; recursos: string[]; id: number }
  | { tipo: 'definir-base'; offset: number; id: number }
  | { tipo: 'fazer-backup'; id: number }
  | { tipo: 'listar-historico'; id: number }
  | { tipo: 'apagar-mantendo-contas'; zerar: boolean; id: number }
  | { tipo: 'tem-dados'; id: number }
  | { tipo: 'obter-chave-sync'; id: number }
  | { tipo: 'definir-chave-sync'; chaveSync: string; id: number }
  | { tipo: 'gerar-chave-sync'; id: number }
  | { tipo: 'obter-chave-publica'; id: number }
  | { tipo: 'partilhar-chave-sync'; publicaPar: string; id: number }
  | { tipo: 'importar-chave-sync-partilhada'; cifrado: string; id: number }

function responder(id: number, dados: Record<string, unknown>) {
  self.postMessage({ tipo: 'resultado', id, ...dados })
}

/**
 * Tenta desbloquear com a sessão persistente (chave-mestre embrulhada no
 * IndexedDB). Se a MK estiver disponível e válida (a tag GCM valida ao
 * desencriptar a BD), carrega a BD sem pedir o PIN. Em caso de erro (chave
 * adulterada/desatualizada), descarta a sessão e mantém a BD bloqueada.
 */
async function tentarAutoDesbloquear(blob: Uint8Array): Promise<void> {
  try {
    const mk = await obterMk()
    if (!mk) return
    const dbBytes = await desencriptarComMk(blob, mk)
    const sql = await obterSql()
    db?.close()
    db = new sql.Database(dbBytes)
    garantirSchemaSync(db)
    db.run('PRAGMA foreign_keys = ON')
    chave = mk
    blobAtual = blob
  } catch {
    await limparMk().catch(() => {})
  }
}

type MensagemSeguranca = Extract<
  Mensagem,
  | { tipo: 'estado' }
  | { tipo: 'desbloquear' }
  | { tipo: 'definir-password' }
  | { tipo: 'alterar-password' }
  | { tipo: 'remover-password' }
  | { tipo: 'bloquear' }
  | { tipo: 'recuperar' }
  | { tipo: 'definir-pin-novo' }
>

async function lidarSeguranca(mensagem: MensagemSeguranca): Promise<void> {
  switch (mensagem.tipo) {
    case 'estado': {
      const blob = await storage.ler(NOME_FICHEIRO)
      const encriptada = blob ? estaEncriptado(blob) : false
      // Sem PIN garante a BD carregada para reportar corretamente o estado de
      // bloqueio (db === null). Com PIN, tenta a sessão persistente; se não
      // existir, db fica null até `desbloquear` (pede o PIN).
      if (!encriptada && !db) await inicializar()
      else if (encriptada && blob && !db) await tentarAutoDesbloquear(blob)
      responder(mensagem.id, { encriptada, bloqueada: db === null })
      break
    }
    case 'desbloquear': {
      const blob = await storage.ler(NOME_FICHEIRO)
      if (!blob || !estaEncriptado(blob)) {
        // Sem PIN: garante a BD crua carregada.
        if (!db) await inicializar()
        responder(mensagem.id, { ok: true })
        break
      }
      // Lança "PIN incorreto." se a tag GCM não validar.
      const { dbBytes, mk } = await desencriptarComPin(blob, mensagem.password)
      const sql = await obterSql()
      db?.close()
      db = new sql.Database(dbBytes)
      garantirSchemaSync(db)
      db.run('PRAGMA foreign_keys = ON')
      chave = mk
      blobAtual = blob
      // Ficheiro antigo (PIN com PBKDF2): re-embrulha a MK com Argon2id (v3).
      if (precisaMigrar(blob)) {
        blobAtual = await reaplicarPin(blob, mk, mensagem.password)
        await storage.gravar(NOME_FICHEIRO, blobAtual)
      }
      // Sessão persistente: embrulha a MK para sobreviver a reloads.
      await guardarMk(mk).catch(() => {})
      responder(mensagem.id, { ok: true })
      break
    }
    case 'recuperar': {
      const blob = await storage.ler(NOME_FICHEIRO)
      if (!blob || !estaEncriptado(blob)) {
        throw new ErroRecurso('A base de dados não tem PIN definido.')
      }
      // Lança "Chave mestre inválida." se a tag GCM não validar.
      const { dbBytes, mk } = await desencriptarComRecuperacao(blob, mensagem.chaveRecuperacao)
      const sql = await obterSql()
      db?.close()
      db = new sql.Database(dbBytes)
      garantirSchemaSync(db)
      db.run('PRAGMA foreign_keys = ON')
      chave = mk
      blobAtual = blob
      await guardarMk(mk).catch(() => {})
      responder(mensagem.id, { ok: true })
      break
    }
    case 'definir-password': {
      if (!ehPinValido(mensagem.password)) {
        throw new ErroRecurso('O PIN deve ter exatamente 6 algarismos.')
      }
      if (!db) await inicializar()
      if (!db) throw new ErroRecurso('Base de dados bloqueada.')
      if (chave) throw new ErroRecurso('Já existe PIN.')

      const { blob, chaveRecuperacao, mk } = await encriptarComPin(exportarDb(), mensagem.password)
      await storage.gravar(NOME_FICHEIRO, blob)
      chave = mk
      blobAtual = blob
      await guardarMk(mk).catch(() => {})
      responder(mensagem.id, { ok: true, chaveRecuperacao })
      break
    }
    case 'alterar-password': {
      if (!ehPinValido(mensagem.passwordNova)) {
        throw new ErroRecurso('O PIN deve ter exatamente 6 algarismos.')
      }
      if (!chave || !blobAtual) throw new ErroRecurso('Sem PIN definido.')
      if (!(await verificarPin(blobAtual, mensagem.passwordAtual, chave))) {
        throw new ErroRecurso('PIN atual incorreto.')
      }

      blobAtual = await reaplicarPin(blobAtual, chave, mensagem.passwordNova)
      await storage.gravar(NOME_FICHEIRO, blobAtual)
      responder(mensagem.id, { ok: true })
      break
    }
    case 'definir-pin-novo': {
      if (!ehPinValido(mensagem.password)) {
        throw new ErroRecurso('O PIN deve ter exatamente 6 algarismos.')
      }
      if (!chave || !blobAtual) throw new ErroRecurso('Base de dados não desbloqueada.')

      blobAtual = await reaplicarPin(blobAtual, chave, mensagem.password)
      await storage.gravar(NOME_FICHEIRO, blobAtual)
      responder(mensagem.id, { ok: true })
      break
    }
    case 'remover-password': {
      if (!chave || !blobAtual) throw new ErroRecurso('Sem PIN definido.')
      if (!(await verificarPin(blobAtual, mensagem.passwordAtual, chave))) {
        throw new ErroRecurso('PIN atual incorreto.')
      }

      await storage.gravar(NOME_FICHEIRO, exportarDb()) // guarda cru (sem encriptação)
      chave = null
      blobAtual = null
      await limparMk().catch(() => {})
      responder(mensagem.id, { ok: true })
      break
    }
    case 'bloquear': {
      // Persiste escritas pendentes antes de limpar (com o debounce da
      // persistência, uma escrita recente pode ainda não estar no OPFS).
      if (db && sujo) await persistirAgora()
      // Limpa a chave e a BD da memória; o próximo acesso exige desbloquear.
      db?.close()
      db = null
      chave = null
      blobAtual = null
      inicializarPromise = null
      // Apaga a sessão persistente (a MK embrulhada) para exigir o PIN a seguir.
      await limparMk().catch(() => {})
      responder(mensagem.id, { ok: true })
      break
    }
  }
}

async function lidar(mensagem: Mensagem): Promise<void> {
  try {
    // Mensagens de estado/desbloqueio/gestão de password não exigem a BD aberta.
    switch (mensagem.tipo) {
      case 'definir-base': {
        offsetIds = mensagem.offset
        responder(mensagem.id, { ok: true })
        return
      }
      case 'fazer-backup': {
        await fazerBackupImpl()
        responder(mensagem.id, { ok: true })
        return
      }
      case 'listar-historico': {
        responder(mensagem.id, { historico: await lerHistorico() })
        return
      }
      case 'obter-chave-publica': {
        responder(mensagem.id, { chavePublica: await obterChavePublicaLocal() })
        return
      }
      case 'estado':
      case 'desbloquear':
      case 'definir-password':
      case 'alterar-password':
      case 'remover-password':
      case 'bloquear':
      case 'recuperar':
      case 'definir-pin-novo':
        await lidarSeguranca(mensagem)
        return
      default:
        break
    }

    if (!db) await inicializar()
    if (!db) throw new ErroRecurso('Base de dados bloqueada. Desbloqueia primeiro.')
    const ctx = criarContextoSqlJs(db, offsetIds)

    switch (mensagem.tipo) {
      case 'listar': {
        const config = configRecurso(mensagem.recurso)
        responder(mensagem.id, { linhas: listarRecurso(ctx, config, mensagem.filtros ?? {}) })
        break
      }
      case 'tem-dados': {
        const contas = Number(ctx.consultar('SELECT COUNT(*) AS n FROM Conta')[0]?.n ?? 0)
        const planos = Number(ctx.consultar('SELECT COUNT(*) AS n FROM Plano')[0]?.n ?? 0)
        responder(mensagem.id, { temDados: contas > 0 || planos > 0 })
        break
      }
      case 'obter-chave-sync': {
        responder(mensagem.id, { chaveSync: await lerChaveSync() })
        break
      }
      case 'definir-chave-sync': {
        if (!ehChaveSyncValida(mensagem.chaveSync)) {
          throw new ErroRecurso('Chave de sincronização inválida.')
        }
        await gravarChaveSync(mensagem.chaveSync.toLowerCase())
        responder(mensagem.id, { ok: true })
        break
      }
      case 'gerar-chave-sync': {
        const chaveSync = gerarChaveSyncHex()
        await gravarChaveSync(chaveSync)
        responder(mensagem.id, { chaveSync })
        break
      }
      case 'partilhar-chave-sync': {
        const chaveSync = await lerChaveSync()
        if (!chaveSync) throw new ErroRecurso('Chave de sincronização em falta.')
        const publicaPar = await importarChavePublica(mensagem.publicaPar)
        responder(mensagem.id, { cifrado: await cifrarChaveSync(chaveSync, publicaPar) })
        break
      }
      case 'importar-chave-sync-partilhada': {
        const privada = await obterChavePrivada()
        const chaveSync = await decifrarChaveSync(mensagem.cifrado, privada)
        if (!ehChaveSyncValida(chaveSync)) {
          throw new ErroRecurso('Chave de sincronização inválida.')
        }
        await gravarChaveSync(chaveSync.toLowerCase())
        responder(mensagem.id, { ok: true })
        break
      }
      case 'obter': {
        const config = configRecurso(mensagem.recurso)
        responder(mensagem.id, { linha: obterRecurso(ctx, config, mensagem.chave) })
        break
      }
      case 'criar': {
        const config = configRecurso(mensagem.recurso)
        const linha = criarRecurso(ctx, config, mensagem.corpo)
        // Guarda os valores de entrada (em bruto) sobre os valores convertidos,
        // para a sincronização não reaplicar as conversões (ex.: % → decimal).
        const dados = { ...linha, ...mensagem.corpo }
        registarEvento(ctx, 'criar', mensagem.recurso, String(linha[config.chave]), dados)
        await confirmarEscrita()
        responder(mensagem.id, { linha })
        break
      }
      case 'atualizar': {
        const config = configRecurso(mensagem.recurso)
        const linha = atualizarRecurso(ctx, config, mensagem.chave, mensagem.corpo)
        registarEvento(ctx, 'atualizar', mensagem.recurso, String(mensagem.chave), mensagem.corpo)
        await confirmarEscrita()
        responder(mensagem.id, { linha })
        break
      }
      case 'remover': {
        const config = configRecurso(mensagem.recurso)
        const resultado = removerRecurso(ctx, config, mensagem.chave)
        registarEvento(ctx, 'remover', mensagem.recurso, String(mensagem.chave), {})
        await confirmarEscrita()
        responder(mensagem.id, resultado)
        break
      }
      case 'query': {
        responder(mensagem.id, { linhas: ctx.consultar(mensagem.sql, mensagem.params ?? []) })
        break
      }
      case 'exec': {
        const resultado = ctx.executar(mensagem.sql, mensagem.params ?? [])
        await confirmarEscrita()
        responder(mensagem.id, { mudancas: resultado.mudancas })
        break
      }
      case 'salvar': {
        await persistirAgora()
        responder(mensagem.id, {})
        break
      }
      case 'listar-eventos': {
        let sql = 'SELECT id_evento, tipo, recurso, chave, dados, criado_em, relogio FROM Evento WHERE id_evento > ?'
        const params: unknown[] = [mensagem.depoisDe]
        if (mensagem.proprios) {
          // Apenas os eventos criados por este dispositivo (intervalo próprio).
          sql += ' AND id_evento > ? AND id_evento <= ?'
          params.push(offsetIds, offsetIds + ESPACAMENTO)
        }
        sql += ' ORDER BY id_evento'
        responder(mensagem.id, { eventos: ctx.consultar(sql, params) })
        break
      }
      case 'aplicar-eventos': {
        aplicarEventos(ctx, mensagem.eventos)
        await confirmarEscrita()
        responder(mensagem.id, { ok: true })
        break
      }
      case 'reconstruir-historico': {
        const aplicados = reconstruirHistorico(ctx, mensagem.recursos)
        await confirmarEscrita()
        responder(mensagem.id, { ok: true, aplicados })
        break
      }
      case 'investir': {
        const resultado = investir(ctx, mensagem.corpo)
        registarEvento(ctx, 'investir', 'movimentos', null, mensagem.corpo)
        await confirmarEscrita()
        responder(mensagem.id, resultado)
        break
      }
      case 'resgatar': {
        const resultado = resgatar(ctx, mensagem.corpo)
        registarEvento(ctx, 'resgatar', 'movimentos', null, mensagem.corpo)
        await confirmarEscrita()
        responder(mensagem.id, resultado)
        break
      }
      case 'transferencia': {
        const resultado = transferencia(ctx, mensagem.corpo)
        // O id da transferência viaja no evento para a anulação ser sincronizada
        // com o MESMO identificador estável nos dois dispositivos.
        registarEvento(ctx, 'transferencia', 'movimentos', null, {
          ...mensagem.corpo,
          id_transferencia: resultado.id_transferencia,
        })
        await confirmarEscrita()
        responder(mensagem.id, resultado)
        break
      }
      case 'anular-transferencia': {
        const resultado = anularTransferencia(ctx, mensagem.idMovimento)
        // Propaga a anulação como um "remover" do pseudo-recurso `transferencias`,
        // chaveado pelo id estável da transferência.
        registarEvento(ctx, 'remover', 'transferencias', String(resultado.id_transferencia), {})
        await confirmarEscrita()
        responder(mensagem.id, resultado)
        break
      }
      case 'exportar': {
        responder(mensagem.id, { bytes: exportarDb() })
        break
      }
      case 'restaurar': {
        const sql = await obterSql()
        validarBackup(mensagem.bytes, sql)
        db?.close()
        db = new sql.Database(mensagem.bytes)
        garantirSchemaSync(db)
        db.run('PRAGMA foreign_keys = ON')
        await persistirAgora()
        const ctxNovo = criarContextoSqlJs(db)
        const contas = Number(ctxNovo.consultar('SELECT COUNT(*) AS n FROM Conta')[0]?.n ?? 0)
        responder(mensagem.id, { ok: true, contas })
        break
      }
      case 'apagar': {
        const sql = await obterSql()
        db?.close()
        db = new sql.Database()
        db.run(SCHEMA_SQL)
        definirBaseIds(criarContextoSqlJs(db), offsetIds)
        db.run('PRAGMA foreign_keys = ON')
        // Reset nuclear: remove também o PIN (a BD volta a ficar crua).
        chave = null
        blobAtual = null
        await limparMk().catch(() => {})
        await storage.gravar(NOME_FICHEIRO, exportarDb())
        responder(mensagem.id, { ok: true })
        break
      }
      case 'apagar-mantendo-contas': {
        // Apaga tudo exceto as contas bancárias e regista eventos de remoção
        // para a sincronização propagar a eliminação ao par.
        ctx.transacao(() => {
          const gastos = ctx.consultar('SELECT id_gasto FROM Gasto')
          const rendimentos = ctx.consultar('SELECT id_rendimento FROM Rendimento')
          const posicoes = ctx.consultar('SELECT id_posicao FROM Posicao_Investimento')
          const desafios = ctx.consultar('SELECT id_desafio FROM Desafio')
          const percentagens = ctx.consultar('SELECT id_percentagem_plano FROM Percentagem_Plano')
          const planos = ctx.consultar('SELECT mes_ano FROM Plano')
          const movimentos = mensagem.zerar ? ctx.consultar('SELECT id_movimento FROM Movimento') : []

          ctx.executar('DELETE FROM Gasto')
          ctx.executar('DELETE FROM Rendimento')
          ctx.executar('DELETE FROM Posicao_Investimento')
          ctx.executar('DELETE FROM Desafio')
          ctx.executar('DELETE FROM Percentagem_Plano')
          ctx.executar('DELETE FROM Plano')
          if (mensagem.zerar) {
            ctx.executar('DELETE FROM Movimento')
            ctx.executar('UPDATE Conta SET valor = 0, valor_investido = 0, valor_atual = 0')
          }

          for (const g of gastos) registarEvento(ctx, 'remover', 'gastos', String(g.id_gasto), {})
          for (const r of rendimentos) registarEvento(ctx, 'remover', 'rendimentos', String(r.id_rendimento), {})
          for (const p of posicoes) registarEvento(ctx, 'remover', 'posicoes-investimento', String(p.id_posicao), {})
          for (const d of desafios) registarEvento(ctx, 'remover', 'desafios', String(d.id_desafio), {})
          for (const pp of percentagens)
            registarEvento(ctx, 'remover', 'percentagens-plano', String(pp.id_percentagem_plano), {})
          for (const pl of planos) registarEvento(ctx, 'remover', 'planos', String(pl.mes_ano), {})
          for (const m of movimentos) registarEvento(ctx, 'remover', 'movimentos', String(m.id_movimento), {})
        })
        await persistirAgora()
        responder(mensagem.id, { ok: true })
        break
      }
    }
  } catch (erro) {
    responder(mensagem.id, { erro: erro instanceof Error ? erro.message : String(erro) })
  }
}

self.onmessage = (evento: MessageEvent<Mensagem>) => {
  const mensagem = evento.data

  // Processa as mensagens em fila para evitar corridas entre operações
  // (em particular o `db.export()` em persistir fecha/reabre a ligação).
  pendentes += 1
  fila = fila
    .then(() => lidar(mensagem))
    .catch(() => {})
    .finally(() => {
      pendentes -= 1
    })
}
