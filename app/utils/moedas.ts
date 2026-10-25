/**
 * Lista abrangente de moedas fiduciárias (ISO 4217), gerada a partir dos dados
 * ICU do runtime (`Intl.supportedValuesOf` + `Intl.DisplayNames`). Assim a app
 * suporta utilizadores de qualquer parte do mundo sem manter uma lista manual.
 */

export type Moeda = {
  sigla: string
  moeda: string
}

/** Códigos ISO 4217 não-fiduciários/especiais, excluídos da lista. */
const NAO_FIDUCIARIAS = new Set([
  'XAU', 'XAG', 'XPT', 'XPD', // metais preciosos
  'XDR', 'XSU', 'XUA', // direitos especiais de saque (FMI)
  'XXX', 'XTS', // sem moeda / testes
  'XBT', 'XBC', 'XBD', 'XBB', // criptomoedas (não oficiais)
])

let cache: Moeda[] | null = null

/** Todas as moedas fiduciárias, ordenadas por nome (pt-PT). */
export function listarMoedas(): Moeda[] {
  cache ??= (() => {
    const nomes = new Intl.DisplayNames('pt-PT', { type: 'currency' })
    return Intl.supportedValuesOf('currency')
      .filter((sigla) => !NAO_FIDUCIARIAS.has(sigla))
      .map((sigla) => {
        const nome = nomes.of(sigla) ?? sigla
        return { sigla, moeda: nome.charAt(0).toUpperCase() + nome.slice(1) }
      })
      .sort((a, b) => a.moeda.localeCompare(b.moeda, 'pt-PT'))
  })()
  return cache
}
