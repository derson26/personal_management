/**
 * Filtro «Ano» dos planos (Painel, Plano, Gastos e Rendimentos). O ano vem do
 * `mes_ano` («MM-AAAA») do plano; o ano vazio significa «Todos os anos».
 */
import type { Plano } from '~/types/dominio'
import { indiceMesAno } from '~/utils/formato'

/** «MM-AAAA» -> «AAAA». */
export const anoDoMes = (mesAno: string): string => mesAno.split('-')[1] ?? ''

/** O mês pertence ao ano escolhido (sem ano, todos pertencem). */
export const mesNoAno = (mesAno: string, ano?: string): boolean => !ano || anoDoMes(mesAno) === ano

/** Anos (sem repetidos) dos meses, do mais recente para o mais antigo. */
export function anosDosMeses(meses: string[]): string[] {
  return [...new Set(meses.map(anoDoMes))].filter(Boolean).sort((a, b) => Number(b) - Number(a))
}

/**
 * Plano a mostrar numa moeda e num ano: o Ativo, se for desse ano; senão, o mais
 * recente desse ano. Sem nenhum, `null`.
 */
export function planoDaMoedaNoAno(planos: Plano[], sigla: string, ano: string): Plano | null {
  const candidatos = planos
    .filter((p) => p.sigla_da_moeda === sigla && mesNoAno(p.mes_ano, ano))
    .sort((a, b) => indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano))
  return candidatos.find((p) => p.estado === 'Ativo') ?? candidatos[0] ?? null
}
