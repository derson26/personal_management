import { listarMoedas } from '~/utils/moedas'
import type { Moeda } from '~/utils/moedas'

export type { Moeda }

/**
 * Lista abrangente de moedas fiduciárias (ISO 4217), obtida localmente via
 * `Intl` (sem pedido ao servidor). Inclui um helper para a sigla a partir do nome.
 */
export function useMoedas() {
  const moedas = ref<Moeda[]>(listarMoedas())

  function siglaDe(nome: string): string {
    return moedas.value.find((item) => item.moeda === nome)?.sigla ?? nome
  }

  return { moedas, siglaDe }
}
