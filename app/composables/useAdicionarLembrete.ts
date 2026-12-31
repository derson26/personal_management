import type { LembreteGasto, LembreteRendimento } from '~/types/dominio'
import { adicionarLembrete } from '~/db/cliente'

/**
 * Botão «Adicionar aos Lembretes» dos cards dos gastos e dos rendimentos. O lembrete
 * criado fica ligado ao registo (`id_gasto`/`id_rendimento`): enquanto existir, o
 * botão fica desativado; se for excluído, volta a ficar ativo.
 */
export function useAdicionarLembrete(seccao: 'gastos' | 'rendimentos') {
  const { t } = useI18n()
  const { data: lembretes } = useDados<LembreteGasto | LembreteRendimento>(
    seccao === 'gastos' ? 'lembretes-gasto' : 'lembretes-rendimento',
  )

  const ligados = computed(
    () =>
      new Set(
        (lembretes.value ?? []).map((l) => ('tipo_de_gasto' in l ? l.id_gasto : l.id_rendimento)).filter((id) => id != null),
      ),
  )
  /** Desativado: já está nos lembretes (ou a lista deles ainda não carregou). */
  const temLembrete = (id: number) => !lembretes.value || ligados.value.has(id)

  async function adicionar(id: number, descricao: string): Promise<void> {
    if (temLembrete(id)) return
    try {
      await comOperacao(
        t('lembretes.aAdicionar'),
        () => adicionarLembrete(seccao, id),
        t('lembretes.adicionado', { descricao }),
      )
    } catch {
      // o popup já mostra o erro
    }
  }

  return { temLembrete, adicionar }
}
