/**
 * Armazenamento central dos eventos de sincronização (cifrados).
 *
 * O servidor guarda, por sala (par de dispositivos), uma lista de eventos com o
 * `id_evento` em claro (para a dedup/pull) e o `payload` cifrado ponta-a-ponta
 * (AES-GCM). O servidor NUNCA vê o conteúdo dos eventos.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type EventoServidor = { id_evento: number; payload: string }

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

/** Devolve todos os eventos (cifrados) de uma sala. */
export function listarEventosServidor(sala: string): EventoServidor[] {
  return ler()[sala] ?? []
}

/** Guarda/atualiza eventos (dedup por `id_evento`) e devolve a lista completa. */
export function guardarEventosServidor(sala: string, eventos: EventoServidor[]): EventoServidor[] {
  const dados = ler()
  const existentes = new Map((dados[sala] ?? []).map((e) => [e.id_evento, e]))
  for (const e of eventos) {
    if (typeof e?.id_evento === 'number' && typeof e?.payload === 'string') {
      existentes.set(e.id_evento, e)
    }
  }
  dados[sala] = [...existentes.values()].sort((a, b) => a.id_evento - b.id_evento)
  gravar(dados)
  return dados[sala]
}
