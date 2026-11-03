/**
 * Armazenamento central dos eventos de sincronização (cifrados).
 *
 * O servidor guarda, por sala (código de partilha do grupo), uma lista de
 * eventos com o `id_evento` em claro (para a dedup) e o `payload` cifrado
 * ponta-a-ponta (AES-GCM). Cada evento recebe ainda um `seq` monotónico (ordem
 * de chegada ao servidor) que define a ordem de aplicação.
 *
 * O servidor NUNCA vê o conteúdo dos eventos.
 *
 * Persistência: ficheiro **append-only** NDJSON (`.data/eventos.ndjson`) com um
 * índice em memória. Cada sincronização só acrescenta as linhas novas — em vez
 * de reescrever o ficheiro inteiro a cada pedido (que crescia sem limite e
 * tornava a sincronização cada vez mais lenta). Migra automaticamente o formato
 * antigo (`eventos.json`) para o novo na primeira execução.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { ErroConexao } from '../lib/dispositivo'
import { LIMITES_SYNC } from './limites-sync'

export type EventoServidor = { id_evento: number; seq?: number; payload: string }

type Indice = Map<string, Map<number, EventoServidor>>

/** Quota por sala (grupo). Sem quota, não há limite (testes/legado). */
export type QuotaSala = { eventos: number; bytes: number }

function ordenar(eventos: EventoServidor[]): EventoServidor[] {
  return [...eventos].sort((a, b) => (a.seq ?? a.id_evento) - (b.seq ?? b.id_evento))
}

/** Cria um armazenamento de eventos para um diretório (isolável em testes). */
export function criarArmazenamentoEventos(diretorio: string, quota?: QuotaSala) {
  const ficheiro = join(diretorio, 'eventos.ndjson')
  const ficheiroLegado = join(diretorio, 'eventos.json')
  const ficheiroEpoch = join(diretorio, 'epoch')
  const indice: Indice = new Map()
  /** Bytes de payload guardados por sala (para a quota). */
  const bytesPorSala = new Map<string, number>()

  function contarBytes(sala: string, payload: string): void {
    bytesPorSala.set(sala, (bytesPorSala.get(sala) ?? 0) + payload.length)
  }

  // O `epoch` identifica o "tempo de vida" do armazenamento. É gerado uma vez e
  // persistido; quando o diretório é perdido (deploy sem disco persistente, ex.:
  // Render free) gera-se um novo — os clientes detetam a mudança e reenviam todo
  // o histórico (idempotente), reconstruindo o log de eventos no servidor.
  let epoch = ''
  try {
    if (existsSync(ficheiroEpoch)) {
      const lido = readFileSync(ficheiroEpoch, 'utf-8').trim()
      if (lido) epoch = lido
    }
  } catch {
    // ficheiro ilegível: gera novo abaixo
  }
  if (!epoch) {
    epoch = randomBytes(16).toString('hex')
    try {
      if (!existsSync(diretorio)) mkdirSync(diretorio, { recursive: true })
      writeFileSync(ficheiroEpoch, epoch, 'utf-8')
    } catch {
      // sem persistência do epoch, a deteção de perda fica por conta do restart
    }
  }

  function anexar(linhas: string[]): void {
    if (!linhas.length) return
    if (!existsSync(diretorio)) mkdirSync(diretorio, { recursive: true })
    appendFileSync(ficheiro, linhas.join('\n') + '\n', 'utf-8')
  }

  function carregar(): void {
    if (!existsSync(ficheiro)) return
    try {
      for (const linha of readFileSync(ficheiro, 'utf-8').split('\n')) {
        if (!linha.trim()) continue
        const e = JSON.parse(linha) as { sala?: string } & EventoServidor
        if (typeof e.sala !== 'string' || typeof e.id_evento !== 'number') continue
        let porId = indice.get(e.sala)
        if (!porId) {
          porId = new Map()
          indice.set(e.sala, porId)
        }
        if (!porId.has(e.id_evento)) {
          porId.set(e.id_evento, e)
          contarBytes(e.sala, String(e.payload ?? ''))
        }
      }
    } catch {
      // ficheiro corrompido: recupera vazio
    }
  }

  /** Migra o formato antigo (`eventos.json`: Record<sala, EventoServidor[]>) para NDJSON. */
  function migrarLegado(): void {
    if (!existsSync(ficheiroLegado) || existsSync(ficheiro)) return
    try {
      const dados = JSON.parse(readFileSync(ficheiroLegado, 'utf-8')) as Record<string, EventoServidor[]>
      const linhas: string[] = []
      for (const [sala, eventos] of Object.entries(dados ?? {})) {
        if (!Array.isArray(eventos)) continue
        for (const e of eventos) {
          if (typeof e?.id_evento !== 'number' || typeof e?.payload !== 'string') continue
          if (!indice.has(sala)) indice.set(sala, new Map())
          if (!indice.get(sala)!.has(e.id_evento)) {
            indice.get(sala)!.set(e.id_evento, e)
            contarBytes(sala, e.payload)
            linhas.push(JSON.stringify({ sala, ...e }))
          }
        }
      }
      anexar(linhas)
    } catch {
      // ficheiro legado ilegível: ignora (os clientes re-enviam os eventos novos)
    }
  }

  carregar()
  migrarLegado()

  return {
    /** Identificador do "tempo de vida" do armazenamento (muda se o disco foi perdido). */
    epoch,

    /** Devolve todos os eventos (cifrados) de uma sala, ordenados por `seq`. */
    listar(sala: string): EventoServidor[] {
      return ordenar([...(indice.get(sala)?.values() ?? [])])
    },

    /** Guarda eventos novos (dedup por `id_evento`) e devolve a lista completa da sala. */
    guardar(sala: string, eventos: EventoServidor[]): EventoServidor[] {
      let porId = indice.get(sala)
      if (!porId) {
        porId = new Map()
        indice.set(sala, porId)
      }

      let seq = 0
      for (const e of porId.values()) seq = Math.max(seq, e.seq ?? e.id_evento)

      // Quota: recusa o lote inteiro se, com os eventos novos, a sala passar o limite.
      if (quota) {
        const vistos = new Set<number>()
        let novos = 0
        let bytes = 0
        for (const e of eventos) {
          if (typeof e?.id_evento !== 'number' || typeof e?.payload !== 'string') continue
          if (porId.has(e.id_evento) || vistos.has(e.id_evento)) continue
          vistos.add(e.id_evento)
          novos += 1
          bytes += e.payload.length
        }
        if (
          porId.size + novos > quota.eventos ||
          (bytesPorSala.get(sala) ?? 0) + bytes > quota.bytes
        ) {
          throw new ErroConexao(413, 'O grupo atingiu o limite de armazenamento da sincronização.')
        }
      }

      const linhas: string[] = []
      for (const e of eventos) {
        if (typeof e?.id_evento !== 'number' || typeof e?.payload !== 'string') continue
        if (porId.has(e.id_evento)) continue // já guardado (mantém o seq original)
        contarBytes(sala, e.payload)
        seq += 1
        const guardado = { id_evento: e.id_evento, seq, payload: e.payload }
        porId.set(e.id_evento, guardado)
        linhas.push(JSON.stringify({ sala, ...guardado }))
      }

      anexar(linhas)
      return ordenar([...porId.values()])
    },
  }
}

// Instância padrão usada pela API (diretório `.data` do processo, configurável).
const padrao = criarArmazenamentoEventos(process.env.PM_DATA_DIR ?? join(process.cwd(), '.data'), {
  eventos: LIMITES_SYNC.eventosPorSala,
  bytes: LIMITES_SYNC.bytesPorSala,
})

/** Devolve todos os eventos (cifrados) de uma sala, ordenados por `seq`. */
export function listarEventosServidor(sala: string): EventoServidor[] {
  return padrao.listar(sala)
}

/** Guarda/atualiza eventos (dedup por `id_evento`) e devolve a lista completa. */
export function guardarEventosServidor(sala: string, eventos: EventoServidor[]): EventoServidor[] {
  return padrao.guardar(sala, eventos)
}

/** Devolve o epoch atual do armazenamento (muda quando o log de eventos é perdido). */
export function obterEpochServidor(): string {
  return padrao.epoch
}
