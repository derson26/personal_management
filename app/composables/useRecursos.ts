import { criar, atualizar, remover, listar, obter } from '~/db/cliente'
import type { Corpo, Filtros } from '~/db/cliente'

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
    criar: (corpo: Corpo) => criar(recurso, corpo) as Promise<T>,
    atualizar: (id: string | number, corpo: Corpo) => atualizar(recurso, id, corpo) as Promise<T>,
    remover: (id: string | number) => remover(recurso, id) as Promise<{ ok: boolean }>,
  }
}

/** Extrai a mensagem legível de um erro (inclui erros dos triggers e do repositório). */
export function mensagemDeErro(erro: unknown): string {
  const qualquer = erro as {
    data?: { statusMessage?: string; data?: { mensagem?: string }; message?: string }
    statusMessage?: string
    message?: string
  }
  return (
    qualquer?.data?.data?.mensagem ??
    qualquer?.data?.statusMessage ??
    qualquer?.data?.message ??
    qualquer?.statusMessage ??
    qualquer?.message ??
    'Ocorreu um erro inesperado.'
  )
}
