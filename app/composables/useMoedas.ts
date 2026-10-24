/** Moeda fiduciária (ISO 4217) com sigla e nome. */
export type Moeda = {
  sigla: string
  moeda: string
}

/**
 * Lista abrangente de moedas, obtida do endpoint interno `/api/moedas`.
 * Inclui um helper para obter a sigla a partir do nome.
 */
export function useMoedas() {
  const { data } = useFetch<Moeda[]>('/api/moedas')
  const moedas = computed(() => data.value ?? [])

  function siglaDe(nome: string): string {
    return moedas.value.find((item) => item.moeda === nome)?.sigla ?? nome
  }

  return { moedas, siglaDe }
}
