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
