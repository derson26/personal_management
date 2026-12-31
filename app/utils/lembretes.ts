/**
 * Lembretes de gastos e de rendimentos (cliente): quanto falta para a data de cada
 * lembrete, tipo, ordem e filtros. Usado no ecrã (`LembretesPlano.vue`) e no PDF
 * (`pdf-lembretes.ts`).
 */
import type { Lembrete } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { CHAVE_CATEGORIA, rotuloTipoRendimento } from '~/utils/dominio'
import { dataHoje } from '~/utils/formato'

/** O valor do tipo na BD (`tipo_de_gasto` ou `tipo_de_rendimento`). */
export function tipoDoLembrete(l: Lembrete): string {
  return 'tipo_de_gasto' in l ? l.tipo_de_gasto : l.tipo_de_rendimento
}

/** Categoria do plano (dá a cor): o tipo do gasto ou, no rendimento «Por Categoria», a escolhida. */
export function categoriaDoLembrete(l: Lembrete): string {
  return 'tipo_de_gasto' in l ? l.tipo_de_gasto : (l.categoria ?? '')
}

/** O que acompanha o tipo: o subtipo do gasto ou o nome da categoria do rendimento ('' sem ela). */
export function detalheDoLembrete(l: Lembrete): string {
  if ('tipo_de_gasto' in l) return l.subtipo
  const chave = CHAVE_CATEGORIA[l.categoria ?? '']
  return chave ? t(chave) : ''
}

/** Nome do tipo para mostrar (os dos rendimentos são traduzidos: «Salario» -> «Salário»). */
export function rotuloTipoLembrete(l: Lembrete): string {
  return 'tipo_de_gasto' in l ? l.tipo_de_gasto : rotuloTipoRendimento(l.tipo_de_rendimento, t)
}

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
export function ordenarLembretes<T extends Lembrete>(lista: T[]): T[] {
  return [...lista].sort((a, b) => a.data.localeCompare(b.data) || a.id_lembrete - b.id_lembrete)
}

/** O próximo lembrete (hoje ou depois), ou null. */
export function proximoLembrete<T extends Lembrete>(lista: T[], hoje = dataHoje()): T | null {
  return ordenarLembretes(lista).find((l) => diasAte(l.data, hoje) >= 0) ?? null
}

/** Quantos já passaram da data e quantos ainda não (hoje conta como por vir). */
export function contarLembretes(lista: Lembrete[], hoje = dataHoje()): { passados: number; porVir: number } {
  const passados = lista.filter((l) => diasAte(l.data, hoje) < 0).length
  return { passados, porVir: lista.length - passados }
}

/** Filtros da lista de lembretes (vazio = todos). */
export interface FiltrosLembretes {
  /** Parte da descrição (ou do subtipo; nos rendimentos, do tipo ou da categoria), sem acentos nem maiúsculas. */
  pesquisa?: string
  tipo?: string
  /** Só nos gastos. */
  subtipo?: string
  /** `porVir` (hoje e depois) ou `passados`. */
  quando?: '' | 'porVir' | 'passados'
}

function simplificar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

/** Os lembretes que passam nos filtros (pela ordem em que vieram). */
export function filtrarLembretes<T extends Lembrete>(lista: T[], filtros: FiltrosLembretes, hoje = dataHoje()): T[] {
  const pesquisa = simplificar(filtros.pesquisa ?? '')
  return lista.filter((l) => {
    if (filtros.tipo && tipoDoLembrete(l) !== filtros.tipo) return false
    if (filtros.subtipo && detalheDoLembrete(l) !== filtros.subtipo) return false
    if (filtros.quando === 'porVir' && diasAte(l.data, hoje) < 0) return false
    if (filtros.quando === 'passados' && diasAte(l.data, hoje) >= 0) return false
    const texto = [l.descricao, 'tipo_de_gasto' in l ? '' : rotuloTipoLembrete(l), detalheDoLembrete(l)].join(' ')
    if (pesquisa && !simplificar(texto).includes(pesquisa)) return false
    return true
  })
}

/** Há algum filtro ativo? */
export function temFiltrosLembretes(filtros: FiltrosLembretes): boolean {
  return !!(filtros.pesquisa?.trim() || filtros.tipo || filtros.subtipo || filtros.quando)
}
