/**
 * Armazenamento central dos eventos de sincronização (cifrados).
 *
 * O servidor guarda, por sala (par de dispositivos), uma lista de eventos com o
 * `id_evento` em claro (para a dedup) e o `payload` cifrado ponta-a-ponta
 * (AES-GCM). Cada evento recebe ainda um `seq` monotónico (ordem de chegada ao
 * servidor) que define a ordem de aplicação — assim a ordem reflete a
 * causalidade (um evento dependente só é criado depois de o dispositivo ter
 * recebido o registo referenciado, ou seja, depois de este ter sido enviado).
 *
 * O servidor NUNCA vê o conteúdo dos eventos.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type EventoServidor = { id_evento: number; seq?: number; payload: string }

const DIRETORIO = join(process.cwd(), '.data')
const FICHEIRO = join(DIRETORIO, 'eventos.json')

function ler(): Record<string, EventoServidor[]> {
  if (!existsSync(FICHEIRO)) return {}
  try {
    const dados = JSON.parse(readFileSync(FICHEIRO, 'utf-8')) as Record<string, EventoServidor[]>
    return dados ?? {}
  } catch {
    return {}
  }
}

function gravar(dados: Record<string, EventoServidor[]>): void {
  if (!existsSync(DIRETORIO)) mkdirSync(DIRETORIO, { recursive: true })
  writeFileSync(FICHEIRO, JSON.stringify(dados), 'utf-8')
}

/** Devolve todos os eventos (cifrados) de uma sala, ordenados por `seq`. */
export function listarEventosServidor(sala: string): EventoServidor[] {
  return ordenar(ler()[sala] ?? [])
}

function ordenar(eventos: EventoServidor[]): EventoServidor[] {
  // Fallback para eventos antigos sem `seq`: usa o `id_evento`.
  return eventos.sort((a, b) => (a.seq ?? a.id_evento) - (b.seq ?? b.id_evento))
}

/** Guarda/atualiza eventos (dedup por `id_evento`) e devolve a lista completa. */
export function guardarEventosServidor(sala: string, eventos: EventoServidor[]): EventoServidor[] {
  const dados = ler()
  const existentes = new Map((dados[sala] ?? []).map((e) => [e.id_evento, e]))
  let seq = (dados[sala] ?? []).reduce((max, e) => Math.max(max, e.seq ?? e.id_evento), 0)

  let mudou = false
  for (const e of eventos) {
    if (typeof e?.id_evento !== 'number' || typeof e?.payload !== 'string') continue
    if (existentes.has(e.id_evento)) continue // já guardado (mantém o seq original)
    seq += 1
    existentes.set(e.id_evento, { id_evento: e.id_evento, seq, payload: e.payload })
    mudou = true
  }

  dados[sala] = ordenar([...existentes.values()])
  if (mudou) gravar(dados)
  return dados[sala]
}
