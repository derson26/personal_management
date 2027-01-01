import { agruparValorBase } from '~/utils/valor-base'
import type { Conta, Plano, ValorBasePorMoeda } from '~/types/dominio'

/**
 * Base de cálculo (poupança + investimento) agrupada por moeda, calculada
 * localmente a partir das contas (sem pedido ao servidor).
 */
export function useValorBase() {
  const { data: contas } = useDados<Conta>('contas')
  const { mapa: reservado } = useReservado()
  const moedas = computed<ValorBasePorMoeda[]>(() => agruparValorBase(contas.value ?? [], reservado.value))

  // A moeda escolhida nas páginas. Se ainda não tem poupanças, aparece com a
  // poupança a 0 (nunca com a de outra moeda).
  const { sigla, siglas } = useMoedaAtiva()
  const { data: planos } = useDados<Plano>('planos')
  const { moedas: listaMoedas } = useMoedas()

  function nomeDaMoeda(s: string): string {
    return (
      (planos.value ?? []).find((p) => p.sigla_da_moeda === s)?.moeda ??
      (contas.value ?? []).find((c) => c.sigla_da_moeda === s)?.moeda ??
      listaMoedas.value.find((m) => m.sigla === s)?.moeda ??
      s
    )
  }

  const moedasVisiveis = computed<ValorBasePorMoeda[]>(() => {
    // Com uma só moeda (sem seletor), mostra as poupanças que existirem.
    if (siglas.value.length <= 1) return moedas.value
    const grupo = moedas.value.find((g) => g.sigla_da_moeda === sigla.value)
    return [
      grupo ?? {
        moeda: nomeDaMoeda(sigla.value),
        sigla_da_moeda: sigla.value,
        poupanca: 0,
        investimento: 0,
        liquido: 0,
        valor_base: 0,
        contas: [],
      },
    ]
  })

  return { moedas, moedasVisiveis }
}
