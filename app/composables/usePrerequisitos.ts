import type { Conta, Plano } from '~/types/dominio'

/**
 * Pré-requisitos para criar dados:
 * - um Plano requer uma conta bancária;
 * - Gasto / Rendimento / Desafio requerem uma conta e um plano ativo.
 *
 * `garantir(secao)` verifica os pré-requisitos e, se faltarem, pergunta ao
 * utilizador se quer criar o pré-requisito agora (encaminhando com `?return=`
 * para a página voltar ao sítio de onde veio).
 */
export function usePrerequisitos() {
  const { data: contas } = useDados<Conta>('contas')
  const { data: planos } = useDados<Plano>('planos')
  const { t } = useI18n()
  const route = useRoute()

  const temContas = computed(() => (contas.value ?? []).length > 0)
  const temPlanoAtivo = computed(() =>
    (planos.value ?? []).some((plano) => plano.estado === 'Ativo'),
  )

  /** Os dados (contas + planos) já foram carregados do worker. */
  const carregado = computed(() => contas.value !== null && planos.value !== null)

  type Seccao = 'plano' | 'gasto' | 'rendimento' | 'desafio'

  /** Devolve true se os pré-requisitos estão satisfeitos (ou o user cancelou). */
  async function garantir(secao: Seccao): Promise<boolean> {
    if (!temContas.value) {
      if (await confirmar(t('comum.criarContaPrimeiro'))) {
        await navigateTo(`/contas/inserir?return=${encodeURIComponent(route.fullPath)}`)
      }
      return false
    }
    if (secao !== 'plano' && !temPlanoAtivo.value) {
      if (await confirmar(t('comum.criarPlanoPrimeiro'))) {
        await navigateTo(`/planos/inserir?return=${encodeURIComponent(route.fullPath)}`)
      }
      return false
    }
    return true
  }

  return { temContas, temPlanoAtivo, carregado, garantir }
}
