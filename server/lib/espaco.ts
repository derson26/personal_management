/**
 * Motor do espaço: cada espaço é uma base SQLite (o mesmo `db/schema.sql`, com
 * os mesmos triggers e regras) guardada no Postgres (`espacos.dados`).
 *
 * O servidor é o único sítio onde se escreve: aplica cada operação com o código
 * partilhado do cliente (`app/db/repositorio.ts`, `operacoes.ts`), incrementa a
 * `versao` e grava. O browser recebe uma fotografia (snapshot) completa da base
 * para ler — também offline (só leitura).
 *
 * As escritas de cada espaço são serializadas (fila por espaço) e a gravação
 * confirma a versão (`WHERE versao = $anterior`), por isso duas instâncias do
 * servidor nunca se sobrepõem em silêncio.
 */
import { cifrarDados, decifrarDados } from './cifra-dados'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import {
  atualizarRecurso,
  configRecurso,
  criarRecurso,
  obterRecurso,
  removerRecurso,
  type ContextoBD,
  type Linha,
} from '../../app/db/repositorio'
import { comRegrasDeGasto } from '../../app/db/regras-gastos'
import { atualizarComHistoricoDeReforco } from '../../app/db/regras-plano'
import { fotografarPoupanca } from '../../app/db/poupanca-plano'
import {
  acertarEstadoDoLembrete,
  adicionarLembreteDe,
  ERRO_LEMBRETE_CONTA,
  ERRO_LEMBRETE_CONTA_DESTINO,
  ERRO_LEMBRETE_PAGO,
  ERRO_LEMBRETE_RECEBIDO,
  gastoDoLembrete,
  ligarLembreteAoGasto,
  ligarLembreteAoRendimento,
  normalizarLembrete,
  normalizarLembreteRendimento,
  passarLembreteParaPlanoAtivo,
  reabrirLembreteDoRendimento,
  rendimentoDoLembrete,
  transferirLembretes,
  type PagamentoLembrete,
} from '../../app/db/lembretes'
import { comReservaDePendentes, ERRO_PENDENTE_SEM_SALDO, ERRO_SALDO_RESERVADO } from '../../app/db/reservas'
import { exigirContaSemMovimentos, exigirPlanoSemMovimentos } from '../../app/db/regras-apagar'
import {
  exigirDataNaoFutura,
  exigirPlanoAtivo,
  exigirPlanoAtivoRendimento,
  exigirMaeNaMesmaMoeda,
  marcarAtualizacaoPosicao,
  normalizarMoedaPosicao,
  movimentoPrecisaDePlano,
  transferenciaPrecisaDePlano,
} from '../../app/db/regras-operacoes'
import {
  anularTransferencia,
  efetuarTransferencia,
  investir,
  levantamento,
  normalizarTransferenciaPendente,
  resgatar,
  transferencia,
  transferirAcoes,
} from '../../app/db/operacoes'
import { garantirSchemaSync } from '../../app/db/migracoes'
import { validarBackup } from '../../app/db/backup'
import { bd } from './bd'
import { ErroHttp } from './erros'

/** Tamanho máximo de uma base importada/restaurada. */
export const MAX_BYTES_ESPACO = 50 * 1024 * 1024
/** Um backup automático por espaço, no máximo de 10 em 10 minutos; guarda os 10 mais recentes. */
const INTERVALO_BACKUP_MS = 10 * 60 * 1000
const MAX_BACKUPS = 10

export type Operacao =
  | { tipo: 'criar'; recurso: string; corpo: Record<string, unknown>; reforcoAdicional?: number; lembrete?: boolean }
  | {
      tipo: 'atualizar'
      recurso: string
      chave: string | number
      corpo: Record<string, unknown>
      reforcoAdicional?: number
      /** Só nos lembretes: passa a «Pago»/«Recebido» e regista o gasto ou rendimento nesta conta. */
      pagamento?: PagamentoLembrete
    }
  | { tipo: 'remover'; recurso: string; chave: string | number }
  | { tipo: 'adicionar-lembrete'; recurso: string; chave: string | number }
  | { tipo: 'investir'; corpo: Record<string, unknown> }
  | { tipo: 'resgatar'; corpo: Record<string, unknown> }
  | { tipo: 'transferencia'; corpo: Record<string, unknown> }
  | { tipo: 'efetuar-transferencia'; idPendente: number; corpo: Record<string, unknown> }
  | { tipo: 'levantamento'; corpo: Record<string, unknown> }
  | { tipo: 'transferir-acoes'; corpo: Record<string, unknown> }
  | { tipo: 'anular-transferencia'; idMovimento: number }
  | { tipo: 'apagar-mantendo-contas'; zerar: boolean }
  | { tipo: 'apagar' }

let sqlPromise: Promise<SqlJsStatic> | null = null
function obterSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs()
  return sqlPromise
}

function iso(valor: unknown): string {
  return valor instanceof Date ? valor.toISOString() : String(valor ?? '')
}

type EmCache = { db: Database; versao: number }
const cache = new Map<number, EmCache>()
const filas = new Map<number, Promise<unknown>>()
/** Espaços com uma operação a correr (não se fecham na limpeza da cache). */
const emUso = new Map<number, number>()
/** Última utilização de cada espaço na cache. */
const usadoEm = new Map<number, number>()

/**
 * Memória: o servidor gratuito tem 512 MB e a memória do sql.js (WASM) nunca
 * encolhe, só é reutilizada. Por isso as bases são sempre fechadas quando saem da
 * cache, a cache guarda no máximo `MAX_EM_CACHE` espaços e fecha os que não são
 * usados há `CACHE_PARADO_MS`.
 */
const MAX_EM_CACHE = 4
const CACHE_PARADO_MS = 10 * 60 * 1000

/** Tira o espaço da cache e fecha a base (liberta a memória do sql.js). */
function descartar(idEspaco: number, item: EmCache | undefined = cache.get(idEspaco)): void {
  if (cache.get(idEspaco) === item) {
    cache.delete(idEspaco)
    usadoEm.delete(idEspaco)
  }
  try {
    item?.db.close()
  } catch {
    // já fechada
  }
}

/** Guarda o espaço na cache e fecha os mais antigos que não estão a ser usados. */
function guardarNaCache(idEspaco: number, item: EmCache): void {
  cache.set(idEspaco, item)
  usadoEm.set(idEspaco, Date.now())
  if (cache.size <= MAX_EM_CACHE) return
  const livres = [...cache.keys()]
    .filter((id) => id !== idEspaco && !emUso.get(id))
    .sort((a, b) => (usadoEm.get(a) ?? 0) - (usadoEm.get(b) ?? 0))
  for (const id of livres.slice(0, cache.size - MAX_EM_CACHE)) descartar(id)
}

/** Fecha os espaços parados (chamado de minuto a minuto). */
export function limparCacheParada(agora = Date.now()): number {
  let fechados = 0
  for (const id of [...cache.keys()]) {
    if (!emUso.get(id) && agora - (usadoEm.get(id) ?? 0) >= CACHE_PARADO_MS) {
      descartar(id)
      fechados++
    }
  }
  return fechados
}

let limpeza: ReturnType<typeof setInterval> | null = null
function agendarLimpeza(): void {
  if (limpeza) return
  limpeza = setInterval(() => limparCacheParada(), 60 * 1000)
  limpeza.unref?.()
}

/** Regista a memória quando está perto do limite (aparece nos logs do Render). */
function vigiarMemoria(contexto: string): void {
  const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage()
  if (rss < 350 * 1024 * 1024) return
  const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`
  console.warn(
    `[memoria] ${contexto}: rss ${mb(rss)}, heap ${mb(heapUsed)}, external ${mb(external)}, ` +
      `arrayBuffers ${mb(arrayBuffers)}, espaços em cache ${cache.size}`,
  )
}

/** Corre `fn` depois das operações anteriores do mesmo espaço. */
function emFila<T>(idEspaco: number, fn: () => Promise<T>): Promise<T> {
  agendarLimpeza()
  const anterior = filas.get(idEspaco) ?? Promise.resolve()
  const correr = async () => {
    emUso.set(idEspaco, (emUso.get(idEspaco) ?? 0) + 1)
    try {
      return await fn()
    } finally {
      const n = (emUso.get(idEspaco) ?? 1) - 1
      if (n > 0) emUso.set(idEspaco, n)
      else emUso.delete(idEspaco)
      usadoEm.set(idEspaco, Date.now())
    }
  }
  const resultado = anterior.then(correr, correr)
  filas.set(
    idEspaco,
    resultado.catch(() => {}),
  )
  return resultado
}

/** Abre a base e aplica as migrações. `alterado`: as migrações mudaram dados a gravar. */
function abrirComMigracoes(sql: SqlJsStatic, bytes: Uint8Array | null): { db: Database; alterado: boolean } {
  const db = bytes && bytes.length ? new sql.Database(bytes) : new sql.Database()
  if (!bytes || !bytes.length) db.run(SCHEMA_SQL)
  const alterado = garantirSchemaSync(db, SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  return { db, alterado }
}

function abrir(sql: SqlJsStatic, bytes: Uint8Array | null): Database {
  return abrirComMigracoes(sql, bytes).db
}

/** Exporta a base (o `export()` fecha/reabre a ligação: reativa as FKs). */
function exportar(db: Database): Uint8Array {
  const bytes = db.export()
  db.run('PRAGMA foreign_keys = ON')
  return bytes
}

/** Espaços já abertos (com as migrações aplicadas) desde que o servidor arrancou. */
const migrados = new Set<number>()

/** Carrega o espaço (da cache, se a versão for a mesma que está no Postgres). */
async function carregar(idEspaco: number): Promise<EmCache> {
  const ligacao = await bd()
  const { rows: v } = await ligacao.consulta('SELECT versao FROM espacos WHERE id = $1', [idEspaco])
  if (!v[0]) throw new ErroHttp(404, 'Espaço não encontrado.')
  const versao = Number(v[0].versao)
  const emCache = cache.get(idEspaco)
  if (emCache && emCache.versao === versao) {
    usadoEm.set(idEspaco, Date.now())
    return emCache
  }

  const { rows } = await ligacao.consulta('SELECT dados FROM espacos WHERE id = $1', [idEspaco])
  const dados = rows[0]?.dados as Uint8Array | null
  descartar(idEspaco, emCache)
  const { db, alterado } = abrirComMigracoes(
    await obterSql(),
    dados ? decifrarDados(new Uint8Array(dados), idEspaco) : null,
  )
  const novo = { db, versao }
  // As migrações mudaram dados (ex.: a fotografia «Antes» da poupança do plano):
  // grava já como nova versão, para ficar fixa e o browser descarregar a fotografia.
  if (alterado && dados) {
    const { rows: r } = await ligacao.consulta(
      'UPDATE espacos SET dados = $1, versao = versao + 1, atualizado_em = now() WHERE id = $2 AND versao = $3 RETURNING versao',
      [cifrarDados(exportar(db), idEspaco), idEspaco, versao],
    )
    if (r[0]) novo.versao = Number(r[0].versao)
  }
  guardarNaCache(idEspaco, novo)
  migrados.add(idEspaco)
  vigiarMemoria(`espaço ${idEspaco} carregado`)
  return novo
}

/** Grava a nova versão (com verificação otimista) e faz um backup automático se for altura. */
async function gravar(idEspaco: number, atual: EmCache, idUtilizador: number): Promise<number> {
  // Cifrado com a chave do servidor (PM_CHAVE_DADOS): no Postgres nunca fica em claro.
  const bytes = cifrarDados(exportar(atual.db), idEspaco)
  const ligacao = await bd()
  const novaVersao = await ligacao.transacao(async (consulta) => {
    const { rows } = await consulta(
      `UPDATE espacos SET dados = $1, versao = versao + 1, atualizado_em = now(), atualizado_por = $2
        WHERE id = $3 AND versao = $4 RETURNING versao`,
      [bytes, idUtilizador, idEspaco, atual.versao],
    )
    if (!rows[0]) throw new ErroHttp(409, 'O espaço foi alterado ao mesmo tempo. Tenta de novo.')
    const versao = Number(rows[0].versao)
    const { rows: ultimo } = await consulta(
      'SELECT criado_em FROM espacos_backups WHERE id_espaco = $1 ORDER BY criado_em DESC LIMIT 1',
      [idEspaco],
    )
    const ultimoEm = ultimo[0] ? new Date(iso(ultimo[0].criado_em)).getTime() : 0
    if (Date.now() - ultimoEm >= INTERVALO_BACKUP_MS) {
      // Copia os dados já gravados no próprio Postgres (não volta a enviar a base inteira).
      await consulta(
        'INSERT INTO espacos_backups (id_espaco, versao, dados) SELECT id, versao, dados FROM espacos WHERE id = $1',
        [idEspaco],
      )
      await consulta(
        `DELETE FROM espacos_backups WHERE id_espaco = $1 AND id NOT IN (
           SELECT id FROM espacos_backups WHERE id_espaco = $1 ORDER BY criado_em DESC LIMIT $2)`,
        [idEspaco, MAX_BACKUPS],
      )
    }
    return versao
  })
  atual.versao = novaVersao
  return novaVersao
}

/** Recursos que guardam quem os inseriu e quando (`inserido_por`/`inserido_em`, mostrados nos cards). */
const COM_AUTOR = new Set(['gastos', 'rendimentos', 'lembretes-gasto', 'lembretes-rendimento', 'transferencias-pendentes'])

/**
 * Só transferências que já aconteceram; a data não tem de cair no mês do plano: a
 * transferência conta para o plano Ativo (app/db/regras-operacoes.ts).
 */
function exigirTransferenciaPermitida(ctx: ContextoBD, corpo: Record<string, unknown>): void {
  exigirDataNaoFutura(corpo.data)
  if (transferenciaPrecisaDePlano(ctx, corpo)) exigirPlanoAtivo(ctx, corpo.id_conta_origem)
}

/**
 * O dinheiro das transferências pendentes está reservado: nenhuma operação o pode
 * gastar. Exceções: as correções manuais do saldo (acerto e editar a conta) e apagar dados.
 */
function aplicarComReserva(ctx: ContextoBD, op: Operacao, autor: string): unknown {
  const correcao =
    ((op.tipo === 'criar' || op.tipo === 'atualizar') &&
      (op.recurso === 'contas' || (op.recurso === 'movimentos' && op.corpo?.tipo_operacao === 'Acerto'))) ||
    op.tipo === 'apagar' ||
    op.tipo === 'apagar-mantendo-contas'
  if (correcao) return aplicar(ctx, op, autor)
  const pendente = (op.tipo === 'criar' || op.tipo === 'atualizar') && op.recurso === 'transferencias-pendentes'
  return comReservaDePendentes(
    ctx,
    () => aplicar(ctx, op, autor),
    pendente ? ERRO_PENDENTE_SEM_SALDO : ERRO_SALDO_RESERVADO,
  )
}

function aplicar(ctx: ContextoBD, op: Operacao, autor: string): unknown {
  // Recursos só de leitura (ex.: histórico dos reforços) não se escrevem pela API.
  if ((op.tipo === 'criar' || op.tipo === 'atualizar' || op.tipo === 'remover') && configRecurso(op.recurso).somenteLeitura) {
    throw new ErroHttp(400, 'Este recurso é só de leitura.')
  }
  switch (op.tipo) {
    case 'criar': {
      const config = configRecurso(op.recurso)
      const corpo = op.corpo ?? {}
      const criar = () => {
        const linha = criarRecurso(ctx, config, corpo)
        if (op.recurso === 'posicoes-investimento') return { linha: marcarAtualizacaoPosicao(ctx, linha) }
        // O autor vem da sessão (nunca do corpo: `inserido_por` não é escrevível).
        if (!COM_AUTOR.has(op.recurso)) return { linha }
        ctx.executar(
          `UPDATE ${config.tabela} SET inserido_por = ?, inserido_em = datetime('now') WHERE ${config.chave} = ?`,
          [autor, linha[config.chave]],
        )
        const [quando] = ctx.consultar(
          `SELECT inserido_em FROM ${config.tabela} WHERE ${config.chave} = ?`,
          [linha[config.chave]],
        )
        // «Adicionar aos Lembretes: Sim» no formulário (gastos e rendimentos).
        if (op.lembrete) adicionarLembreteDe(ctx, op.recurso, linha[config.chave], autor)
        // Lembrete num plano anterior, com o plano novo já criado: passa também para o Ativo.
        if (config.tabela === 'Lembrete_Gasto' || config.tabela === 'Lembrete_Rendimento') {
          passarLembreteParaPlanoAtivo(ctx, config.tabela, linha, autor)
        }
        return { linha: { ...linha, inserido_por: autor, inserido_em: quando?.inserido_em ?? null } }
      }
      // O plano Ativo controla rendimentos e movimentos (app/db/regras-operacoes.ts).
      if (op.recurso === 'rendimentos') exigirPlanoAtivoRendimento(ctx, corpo, null)
      if (op.recurso === 'contas') exigirMaeNaMesmaMoeda(ctx, corpo, null)
      if (op.recurso === 'posicoes-investimento') normalizarMoedaPosicao(ctx, corpo, null)
      if (op.recurso === 'lembretes-gasto') normalizarLembrete(ctx, corpo, null)
      if (op.recurso === 'lembretes-rendimento') normalizarLembreteRendimento(ctx, corpo, null)
      if (op.recurso === 'transferencias-pendentes') normalizarTransferenciaPendente(ctx, corpo, null)
      if (op.recurso === 'movimentos' && movimentoPrecisaDePlano(corpo.tipo_operacao)) {
        exigirPlanoAtivo(ctx, corpo.id_conta)
      }
      // Plano novo: fotografia da poupança total nesse momento («Antes»).
      if (op.recurso === 'planos') {
        return ctx.transacao(() => {
          const idPlano = String(criar().linha.id_plano)
          fotografarPoupanca(ctx, idPlano)
          // Os lembretes (gastos e rendimentos) do plano anterior (mesma moeda) passam para o novo.
          transferirLembretes(ctx, idPlano, autor)
          return { linha: obterRecurso(ctx, config, idPlano) }
        })
      }
      // Gastos: só num plano ativo e dentro do valor disponível (app/db/regras-gastos.ts).
      // Com `reforcoAdicional` (aceite no formulário), a falta é reforçada no plano.
      return op.recurso === 'gastos'
        ? comRegrasDeGasto(ctx, corpo, null, criar, { valor: op.reforcoAdicional, autor })
        : criar()
    }
    case 'atualizar': {
      const config = configRecurso(op.recurso)
      const corpo = op.corpo ?? {}
      const chave = String(op.chave)
      const atualizar = () => ({ linha: atualizarRecurso(ctx, config, chave, corpo) })
      if (op.recurso === 'rendimentos') exigirPlanoAtivoRendimento(ctx, corpo, obterRecurso(ctx, config, chave))
      if (op.recurso === 'contas') exigirMaeNaMesmaMoeda(ctx, corpo, obterRecurso(ctx, config, chave))
      if (op.recurso === 'lembretes-gasto') {
        const atual = obterRecurso(ctx, config, chave)
        normalizarLembrete(ctx, corpo, atual)
        const { pagamento } = op
        // Ligado a um gasto, o estado é o do gasto (app/db/lembretes.ts).
        if (atual.id_gasto != null) {
          if (pagamento) throw new ErroHttp(400, ERRO_LEMBRETE_PAGO)
          delete corpo.estado
          if (!Object.keys(corpo).length) return { linha: atual }
        }
        if (pagamento) {
          if (!ctx.consultar('SELECT 1 FROM Conta WHERE id_conta = ?', [pagamento.id_conta]).length) {
            throw new ErroHttp(400, ERRO_LEMBRETE_CONTA)
          }
          // Tudo ou nada: o lembrete, o gasto (com as regras do plano e do saldo) e a ligação.
          return ctx.transacao(() => {
            const { linha } = atualizar()
            const gasto = aplicar(
              ctx,
              { tipo: 'criar', recurso: 'gastos', corpo: gastoDoLembrete(linha, pagamento) },
              autor,
            ) as { linha: Record<string, unknown> }
            ligarLembreteAoGasto(ctx, chave, gasto.linha.id_gasto)
            return { linha: obterRecurso(ctx, config, chave) }
          })
        }
      }
      if (op.recurso === 'lembretes-rendimento') {
        const atual = obterRecurso(ctx, config, chave)
        normalizarLembreteRendimento(ctx, corpo, atual)
        const { pagamento } = op
        // Ligado a um rendimento, está sempre recebido (app/db/lembretes.ts).
        if (atual.id_rendimento != null) {
          if (pagamento) throw new ErroHttp(400, ERRO_LEMBRETE_RECEBIDO)
          if (corpo.estado !== undefined) corpo.estado = 'Recebido'
        }
        if (pagamento) {
          if (!ctx.consultar('SELECT 1 FROM Conta WHERE id_conta = ?', [pagamento.id_conta]).length) {
            throw new ErroHttp(400, ERRO_LEMBRETE_CONTA_DESTINO)
          }
          // Tudo ou nada: o lembrete, o rendimento (com as regras do plano) e a ligação.
          return ctx.transacao(() => {
            const { linha } = atualizar()
            const rendimento = aplicar(
              ctx,
              { tipo: 'criar', recurso: 'rendimentos', corpo: rendimentoDoLembrete(linha, pagamento) },
              autor,
            ) as { linha: Record<string, unknown> }
            ligarLembreteAoRendimento(ctx, chave, rendimento.linha.id_rendimento)
            return { linha: obterRecurso(ctx, config, chave) }
          })
        }
      }
      if (op.recurso === 'transferencias-pendentes') {
        normalizarTransferenciaPendente(ctx, corpo, obterRecurso(ctx, config, chave))
      }
      if (op.recurso === 'posicoes-investimento') {
        normalizarMoedaPosicao(ctx, corpo, obterRecurso(ctx, config, chave))
        return { linha: marcarAtualizacaoPosicao(ctx, atualizar().linha) }
      }
      if (op.recurso === 'movimentos') {
        const atual = obterRecurso(ctx, config, chave)
        if (movimentoPrecisaDePlano(corpo.tipo_operacao ?? atual.tipo_operacao)) {
          exigirPlanoAtivo(ctx, corpo.id_conta ?? atual.id_conta)
        }
      }
      // Reforços do plano: editar para baixo só sem deixar totais negativos (app/db/regras-plano.ts).
      // Cada alteração de reforço fica no histórico (Reforco_Plano), com o autor.
      if (op.recurso === 'percentagens-plano') {
        return atualizarComHistoricoDeReforco(ctx, chave, corpo, atualizar, autor)
      }
      if (op.recurso !== 'gastos') return atualizar()
      const atualizarGasto = () => {
        const resultado = atualizar()
        if (corpo.estado !== undefined) acertarEstadoDoLembrete(ctx, chave, resultado.linha.estado)
        return resultado
      }
      return comRegrasDeGasto(ctx, corpo, obterRecurso(ctx, config, chave), atualizarGasto, {
        valor: op.reforcoAdicional,
        autor,
      })
    }
    case 'remover':
      // Contas e planos com movimentos não se apagam (app/db/regras-apagar.ts).
      if (op.recurso === 'contas') exigirContaSemMovimentos(ctx, op.chave)
      if (op.recurso === 'planos') exigirPlanoSemMovimentos(ctx, op.chave)
      // O lembrete ligado fica (ON DELETE SET NULL), mas volta a estar por pagar.
      if (op.recurso === 'gastos') acertarEstadoDoLembrete(ctx, op.chave, null)
      if (op.recurso === 'rendimentos') reabrirLembreteDoRendimento(ctx, op.chave)
      return removerRecurso(ctx, configRecurso(op.recurso), String(op.chave))
    case 'adicionar-lembrete':
      return { linha: adicionarLembreteDe(ctx, op.recurso, op.chave, autor) }
    case 'investir':
      return investir(ctx, op.corpo ?? {})
    case 'resgatar':
      return resgatar(ctx, op.corpo ?? {})
    case 'transferencia':
      exigirTransferenciaPermitida(ctx, op.corpo ?? {})
      return transferencia(ctx, op.corpo ?? {})
    case 'efetuar-transferencia':
      return efetuarTransferencia(ctx, op.idPendente, op.corpo ?? {}, (dados) => exigirTransferenciaPermitida(ctx, dados))
    case 'levantamento':
      // Como o depósito, o levantamento de uma conta à Ordem não precisa de plano.
      return levantamento(ctx, op.corpo ?? {})
    case 'transferir-acoes':
      // Só muda ações de conta: não mexe em dinheiro, não precisa de plano.
      return transferirAcoes(ctx, op.corpo ?? {})
    case 'anular-transferencia':
      return anularTransferencia(ctx, Number(op.idMovimento))
    case 'apagar-mantendo-contas':
      ctx.transacao(() => {
        ctx.executar('DELETE FROM Gasto')
        ctx.executar('DELETE FROM Rendimento')
        ctx.executar('DELETE FROM Posicao_Investimento')
        ctx.executar('DELETE FROM Desafio')
        ctx.executar('DELETE FROM Percentagem_Plano')
        ctx.executar('DELETE FROM Reforco_Plano')
        ctx.executar('DELETE FROM Lembrete_Gasto')
        ctx.executar('DELETE FROM Lembrete_Rendimento')
        ctx.executar('DELETE FROM Plano')
        if (op.zerar) {
          ctx.executar('DELETE FROM Movimento')
          ctx.executar('DELETE FROM Transferencia_Pendente')
          ctx.executar('UPDATE Conta SET valor = 0, valor_investido = 0, valor_atual = 0')
        }
      })
      return { ok: true }
    case 'apagar':
      // A base vazia já foi criada em `aplicarOperacao`.
      return { ok: true }
    default:
      throw new ErroHttp(400, 'Operação inválida.')
  }
}

/** Aplica uma operação ao espaço e grava. Devolve o resultado e a nova versão. */
export function aplicarOperacao(
  idEspaco: number,
  idUtilizador: number,
  op: Operacao,
  autor = '',
): Promise<{ resultado: unknown; versao: number }> {
  return emFila(idEspaco, async () => {
    const sql = await obterSql()
    let atual = await carregar(idEspaco)
    if (op.tipo === 'apagar') {
      descartar(idEspaco, atual)
      atual = { db: abrir(sql, null), versao: atual.versao }
      guardarNaCache(idEspaco, atual)
    }
    const ctx = criarContextoSqlJs(atual.db)
    let resultado: unknown
    try {
      resultado = aplicarComReserva(ctx, op, autor)
    } catch (erro) {
      // A operação falhou a meio: descarta a cópia em memória (o Postgres tem a boa)
      // e fecha-a (sem o close, a memória do sql.js ficava presa a cada erro).
      descartar(idEspaco, atual)
      // Erros das regras da BD (triggers como "Saldo insuficiente", validações do
      // repositório) são mensagens para o utilizador.
      if (erro instanceof ErroHttp) throw erro
      const status = (erro as { statusCode?: number }).statusCode ?? 400
      throw new ErroHttp(status, erro instanceof Error ? erro.message : String(erro))
    }
    const versao = await gravar(idEspaco, atual, idUtilizador).catch((erro) => {
      descartar(idEspaco, atual)
      throw erro
    })
    vigiarMemoria(`operação ${op.tipo} no espaço ${idEspaco}`)
    return { resultado, versao }
  })
}

/** Fotografia completa da base do espaço (para o browser ler, também offline). */
export function obterSnapshot(idEspaco: number): Promise<{ bytes: Uint8Array; versao: number }> {
  return emFila(idEspaco, async () => {
    const atual = await carregar(idEspaco)
    return { bytes: exportar(atual.db), versao: atual.versao }
  })
}

export async function obterVersao(idEspaco: number): Promise<number> {
  // Na primeira vez abre a base: se uma migração mudar dados, a versão sobe e o browser
  // descarrega a fotografia nova (sem isto só mudava na escrita seguinte).
  if (!migrados.has(idEspaco)) {
    migrados.add(idEspaco)
    await emFila(idEspaco, () => carregar(idEspaco)).catch((erro) =>
      console.error(`[espaco] não foi possível migrar o espaço ${idEspaco}`, erro),
    )
  }
  const ligacao = await bd()
  const { rows } = await ligacao.consulta('SELECT versao FROM espacos WHERE id = $1', [idEspaco])
  if (!rows[0]) throw new ErroHttp(404, 'Espaço não encontrado.')
  return Number(rows[0].versao)
}

/**
 * Substitui os dados do espaço por um ficheiro SQLite (importar os dados de um
 * dispositivo, ou restaurar um backup). Valida que é uma cópia desta app e
 * aplica as migrações de schema.
 */
export function substituirDados(
  idEspaco: number,
  idUtilizador: number,
  bytes: Uint8Array,
): Promise<{ versao: number; contas: number }> {
  return emFila(idEspaco, async () => {
    if (bytes.length > MAX_BYTES_ESPACO) throw new ErroHttp(413, 'Ficheiro demasiado grande.')
    const sql = await obterSql()
    validarBackup(bytes, sql)
    const anterior = await carregar(idEspaco)
    const db = abrir(sql, bytes)
    const atual = { db, versao: anterior.versao }
    descartar(idEspaco, anterior)
    guardarNaCache(idEspaco, atual)
    const versao = await gravar(idEspaco, atual, idUtilizador).catch((erro) => {
      descartar(idEspaco, atual)
      throw erro
    })
    const contas = Number(criarContextoSqlJs(db).consultar('SELECT COUNT(*) AS n FROM Conta')[0]?.n ?? 0)
    return { versao, contas }
  })
}

/** Tem dados? (contas ou planos) — usado para oferecer a importação dos dados antigos. */
export function temDados(idEspaco: number): Promise<boolean> {
  return emFila(idEspaco, async () => {
    const ctx = criarContextoSqlJs((await carregar(idEspaco)).db)
    const n = (tabela: string) => Number(ctx.consultar(`SELECT COUNT(*) AS n FROM ${tabela}`)[0]?.n ?? 0)
    return n('Conta') > 0 || n('Plano') > 0
  })
}

export async function listarBackups(idEspaco: number): Promise<{ id: number; versao: number; criado_em: string; bytes: number }[]> {
  const ligacao = await bd()
  const { rows } = await ligacao.consulta(
    'SELECT id, versao, criado_em, length(dados) AS bytes FROM espacos_backups WHERE id_espaco = $1 ORDER BY criado_em DESC',
    [idEspaco],
  )
  return rows.map((l) => ({
    id: Number(l.id),
    versao: Number(l.versao),
    criado_em: iso(l.criado_em),
    bytes: Number(l.bytes),
  }))
}

export async function restaurarBackup(idEspaco: number, idUtilizador: number, idBackup: number): Promise<{ versao: number; contas: number }> {
  const ligacao = await bd()
  const { rows } = await ligacao.consulta('SELECT dados FROM espacos_backups WHERE id = $1 AND id_espaco = $2', [
    idBackup,
    idEspaco,
  ])
  if (!rows[0]) throw new ErroHttp(404, 'Backup não encontrado.')
  return substituirDados(idEspaco, idUtilizador, decifrarDados(new Uint8Array(rows[0].dados as Uint8Array), idEspaco))
}

/** Valida e normaliza o corpo de uma operação vinda do cliente. */
export function lerOperacao(corpo: unknown): Operacao {
  const o = (corpo ?? {}) as Record<string, unknown>
  const objeto = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
  const chave = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? v : '')
  // Reforço adicional de um gasto (cêntimos inteiros > 0), aceite pelo utilizador.
  const reforco = (v: unknown) =>
    typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? { reforcoAdicional: v } : {}
  // Conta e dia ao marcar um lembrete como «Pago» (gastos) ou «Recebido» (rendimentos).
  const pagamento = (v: unknown) => {
    if ((o.recurso !== 'lembretes-gasto' && o.recurso !== 'lembretes-rendimento') || v === undefined) return {}
    const p = objeto(v)
    return { pagamento: { id_conta: Number(p.id_conta) || 0, ...(typeof p.data === 'string' && p.data ? { data: p.data } : {}) } }
  }
  switch (o.tipo) {
    case 'criar':
      return {
        tipo: 'criar',
        recurso: String(o.recurso ?? ''),
        corpo: objeto(o.corpo),
        ...reforco(o.reforcoAdicional),
        ...(o.lembrete === true ? { lembrete: true } : {}),
      }
    case 'atualizar':
      return {
        tipo: 'atualizar',
        recurso: String(o.recurso ?? ''),
        chave: chave(o.chave),
        corpo: objeto(o.corpo),
        ...reforco(o.reforcoAdicional),
        ...pagamento(o.pagamento),
      }
    case 'remover':
      return { tipo: 'remover', recurso: String(o.recurso ?? ''), chave: chave(o.chave) }
    case 'adicionar-lembrete':
      return { tipo: 'adicionar-lembrete', recurso: String(o.recurso ?? ''), chave: chave(o.chave) }
    case 'investir':
    case 'resgatar':
    case 'transferencia':
    case 'levantamento':
    case 'transferir-acoes':
      return { tipo: o.tipo, corpo: objeto(o.corpo) }
    case 'efetuar-transferencia':
      return { tipo: 'efetuar-transferencia', idPendente: Number(o.idPendente), corpo: objeto(o.corpo) }
    case 'anular-transferencia':
      return { tipo: 'anular-transferencia', idMovimento: Number(o.idMovimento) }
    case 'apagar-mantendo-contas':
      return { tipo: 'apagar-mantendo-contas', zerar: o.zerar === true }
    case 'apagar':
      return { tipo: 'apagar' }
    default:
      throw new ErroHttp(400, 'Operação inválida.')
  }
}

/** N.º de espaços abertos em memória (testes e registo da memória). */
export function espacosEmCache(): number {
  return cache.size
}

/** Limpa a cache (testes). */
export function limparCacheEspacos(): void {
  for (const id of [...cache.keys()]) descartar(id)
  filas.clear()
  emUso.clear()
  migrados.clear()
}

export type { Linha }
