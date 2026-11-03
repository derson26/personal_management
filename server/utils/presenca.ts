/**
 * Presença dos dispositivos em memória.
 *
 * Cada dispositivo faz um heartbeat a cada 5 s. Antes, cada heartbeat
 * reescrevia o `conexoes.json` inteiro (ou fazia um UPDATE no Postgres). O
 * "online" só precisa de saber se houve um heartbeat nos últimos 15 s, por isso
 * a presença fica em memória e só vai para o armazenamento quando o browser ou
 * o país mudam, ou de `INTERVALO_PERSISTIR_MS` em `INTERVALO_PERSISTIR_MS`.
 */
import type { Dispositivo, MetaDispositivo } from '../lib/dispositivo'

export const INTERVALO_PERSISTIR_MS = 10 * 60 * 1000

type Presenca = { visto_em: number; browser?: string; pais?: string; persistido_em: number }

export function criarPresenca(agora: () => number = Date.now) {
  const presencas = new Map<string, Presenca>()

  /**
   * Regista um heartbeat. Devolve true se deve ser persistido (primeira vez,
   * metadados diferentes ou passou o intervalo desde a última persistência).
   */
  function registar(id: string, meta: MetaDispositivo): boolean {
    const t = agora()
    const anterior = presencas.get(id)
    const mudou =
      !anterior ||
      (meta.browser !== undefined && meta.browser !== anterior.browser) ||
      (meta.pais !== undefined && meta.pais !== anterior.pais)
    const persistir = mudou || t - anterior.persistido_em >= INTERVALO_PERSISTIR_MS
    presencas.set(id, {
      visto_em: t,
      browser: meta.browser ?? anterior?.browser,
      pais: meta.pais ?? anterior?.pais,
      persistido_em: persistir ? t : anterior!.persistido_em,
    })
    return persistir
  }

  /** Sobrepõe a presença em memória (mais recente) ao registo guardado. */
  function aplicar<T extends Dispositivo>(d: T): T {
    const p = presencas.get(d.id)
    if (!p) return d
    const guardado = d.visto_em ? Date.parse(d.visto_em) : 0
    if (p.visto_em <= guardado) return d
    return {
      ...d,
      visto_em: new Date(p.visto_em).toISOString(),
      browser: p.browser ?? d.browser,
      pais: p.pais ?? d.pais,
    }
  }

  function esquecer(id: string): void {
    presencas.delete(id)
  }

  return { registar, aplicar, esquecer }
}

export const presenca = criarPresenca()
