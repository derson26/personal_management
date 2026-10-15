export type Corpo = Record<string, unknown>

/**
 * Cliente para o CRUD genérico de /api/recursos/:recurso.
 * Os recursos disponíveis estão definidos em server/utils/recursos.ts.
 */
export function useRecursos<T>(recurso: string) {
  const base = `/api/recursos/${recurso}`

  return {
    listar: (query?: Corpo) => $fetch<T[]>(base, { query }),
    obter: (id: string | number) => $fetch<T>(`${base}/${id}`),
    criar: (corpo: Corpo) => $fetch<T>(base, { method: 'POST', body: corpo }),
    atualizar: (id: string | number, corpo: Corpo) =>
      $fetch<T>(`${base}/${id}`, { method: 'PATCH', body: corpo }),
    remover: (id: string | number) => $fetch<{ ok: boolean }>(`${base}/${id}`, { method: 'DELETE' }),
  }
}

/** Extrai a mensagem legível de um erro do $fetch (inclui erros dos triggers). */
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
