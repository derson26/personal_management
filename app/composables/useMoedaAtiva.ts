import type { Conta, Plano } from '~/types/dominio'
import { planoMaisRecente } from '~/utils/plano'

const CHAVE_LOCAL = 'pm.moeda'

function lerLocal(): string {
  try {
    return (import.meta.client && localStorage.getItem(CHAVE_LOCAL)) || ''
  } catch {
    return ''
  }
}

/**
 * Moeda escolhida para ver os dados (um plano por mês e por moeda). As páginas
 * mostram só os planos, gastos, rendimentos e contas desta moeda. A escolha é
 * partilhada entre páginas e memorizada no browser.
 *
 * `siglas`: moedas com planos ou contas. Sem escolha válida, usa a moeda do
 * plano mais recente (ou da primeira conta).
 */
export function useMoedaAtiva() {
  const { data: planos } = useDados<Plano>('planos')
  const { data: contas } = useDados<Conta>('contas')
  const escolhida = useState<string>('pm.moeda.escolhida', lerLocal)

  const siglas = computed(() => {
    const todas = new Set<string>()
    for (const p of planos.value ?? []) todas.add(p.sigla_da_moeda)
    for (const c of contas.value ?? []) todas.add(c.sigla_da_moeda)
    return [...todas].sort()
  })

  const sigla = computed(() => {
    if (escolhida.value && siglas.value.includes(escolhida.value)) return escolhida.value
    return (
      planoMaisRecente(planos.value ?? [])?.sigla_da_moeda ??
      contas.value?.[0]?.sigla_da_moeda ??
      escolhida.value ??
      'EUR'
    )
  })

  function escolher(nova: string) {
    escolhida.value = nova
    try {
      localStorage.setItem(CHAVE_LOCAL, nova)
    } catch {
      // sem armazenamento: a escolha dura só esta visita
    }
  }

  return { siglas, sigla, escolher }
}
