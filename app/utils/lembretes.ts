/**
 * Lembretes de gastos (cliente): quanto falta para a data de cada lembrete. Usado
 * no ecrã (`gastos/lembretes.vue`) e no PDF (`pdf-lembretes.ts`).
 */
import type { LembreteGasto } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { dataHoje } from '~/utils/formato'

/** Dias de `hoje` até `data` (`AAAA-MM-DD`; negativo se já passou). */
export function diasAte(data: string, hoje = dataHoje()): number {
  const dia = (texto: string) => Date.UTC(Number(texto.slice(0, 4)), Number(texto.slice(5, 7)) - 1, Number(texto.slice(8, 10)))
  return Math.round((dia(data) - dia(hoje)) / 86_400_000)
}

export type EstadoLembrete = 'hoje' | 'breve' | 'futuro' | 'passou'

/** «Hoje», «Amanhã», «Faltam N dias», «Ontem» ou «Há N dias», e o estado (para a cor). */
export function quandoLembrete(data: string, hoje = dataHoje()): { texto: string; estado: EstadoLembrete } {
  const n = diasAte(data, hoje)
  if (n === 0) return { texto: t('lembretes.hoje'), estado: 'hoje' }
  if (n === 1) return { texto: t('lembretes.amanha'), estado: 'breve' }
  if (n === -1) return { texto: t('lembretes.ontem'), estado: 'passou' }
  if (n > 1) return { texto: t('lembretes.faltam', { n }), estado: n <= 7 ? 'breve' : 'futuro' }
  return { texto: t('lembretes.passou', { n: -n }), estado: 'passou' }
}

/** Lembretes pela data (e pela ordem em que foram inseridos). */
export function ordenarLembretes(lista: LembreteGasto[]): LembreteGasto[] {
  return [...lista].sort((a, b) => a.data.localeCompare(b.data) || a.id_lembrete - b.id_lembrete)
}

/** O próximo lembrete (hoje ou depois), ou null. */
export function proximoLembrete(lista: LembreteGasto[], hoje = dataHoje()): LembreteGasto | null {
  return ordenarLembretes(lista).find((l) => diasAte(l.data, hoje) >= 0) ?? null
}

/** Quantos já passaram da data e quantos ainda não (hoje conta como por vir). */
export function contarLembretes(lista: LembreteGasto[], hoje = dataHoje()): { passados: number; porVir: number } {
  const passados = lista.filter((l) => diasAte(l.data, hoje) < 0).length
  return { passados, porVir: lista.length - passados }
}

/** Filtros da lista de lembretes (vazio = todos). */
export interface FiltrosLembretes {
  /** Parte da descrição (ou do subtipo), sem acentos nem maiúsculas. */
  pesquisa?: string
  tipo?: string
  subtipo?: string
  /** `porVir` (hoje e depois) ou `passados`. */
  quando?: '' | 'porVir' | 'passados'
}

function simplificar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

/** Os lembretes que passam nos filtros (pela ordem em que vieram). */
export function filtrarLembretes(lista: LembreteGasto[], filtros: FiltrosLembretes, hoje = dataHoje()): LembreteGasto[] {
  const pesquisa = simplificar(filtros.pesquisa ?? '')
  return lista.filter((l) => {
    if (filtros.tipo && l.tipo_de_gasto !== filtros.tipo) return false
    if (filtros.subtipo && l.subtipo !== filtros.subtipo) return false
    if (filtros.quando === 'porVir' && diasAte(l.data, hoje) < 0) return false
    if (filtros.quando === 'passados' && diasAte(l.data, hoje) >= 0) return false
    if (pesquisa && !simplificar(`${l.descricao} ${l.subtipo}`).includes(pesquisa)) return false
    return true
  })
}

/** Há algum filtro ativo? */
export function temFiltrosLembretes(filtros: FiltrosLembretes): boolean {
  return !!(filtros.pesquisa?.trim() || filtros.tipo || filtros.subtipo || filtros.quando)
}
