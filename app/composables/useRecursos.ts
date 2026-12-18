import { criar, atualizar, remover, listar, obter } from '~/db/cliente'
import type { Corpo, Filtros, OpcoesEscrita } from '~/db/cliente'
import { MAPA_ERROS } from '~/i18n'
import { traduzir } from '~/composables/useI18n'

export type { Corpo }

/**
 * Cliente para o CRUD genérico local (worker + OPFS).
 * As escritas vão direto ao worker; as leituras usam preferencialmente `useDados`
 * (reativo), mas `listar`/`obter` continuam disponíveis para casos pontuais.
 */
export function useRecursos<T>(recurso: string) {
  return {
    listar: (query?: Filtros) => listar(recurso, query ?? {}) as Promise<T[]>,
    obter: (id: string | number) => obter(recurso, id) as Promise<T>,
    criar: (corpo: Corpo, extra?: OpcoesEscrita) => criar(recurso, corpo, extra) as Promise<T>,
    atualizar: (id: string | number, corpo: Corpo, extra?: OpcoesEscrita) =>
      atualizar(recurso, id, corpo, extra) as Promise<T>,
    remover: (id: string | number) => remover(recurso, id) as Promise<{ ok: boolean }>,
  }
}

/**
 * Extrai a mensagem legível de um erro (inclui erros dos triggers e do
 * repositório) e traduz as mensagens conhecidas da BD/servidor (via `MAPA_ERROS`).
 */
export function mensagemDeErro(erro: unknown): string {
  const qualquer = erro as {
    data?: { statusMessage?: string; data?: { mensagem?: string }; message?: string }
    statusMessage?: string
    message?: string
  }
  // `||` e não `??`: um texto vazio (ex.: `statusMessage: ''` de um erro 500 ou
  // do HTTP/2) não é uma mensagem, passa ao seguinte.
  const bruto =
    qualquer?.data?.data?.mensagem ||
    qualquer?.data?.statusMessage ||
    qualquer?.data?.message ||
    qualquer?.statusMessage ||
    qualquer?.message ||
    ''

  if (!bruto) return traduzir('erros.inesperado')

  const chave = MAPA_ERROS[bruto]
  return chave ? traduzir(chave) : bruto
}
