import type { Conta, Gasto } from '~/types/dominio'

/**
 * Apagar um gasto e passá-lo a «Efetuado» (lista de gastos, gastos pendentes e
 * extrato): pedem confirmação e mostram o spinner e o popup do resultado
 * (`comOperacao`). Devolvem `true` quando a operação foi feita.
 */
export function useAcoesGasto() {
  const { t } = useI18n()
  const gastos = useRecursos<Gasto>('gastos')

  async function correr(texto: string, acao: () => Promise<unknown>, sucesso: string): Promise<boolean> {
    try {
      await comOperacao(texto, acao, sucesso)
      return true
    } catch {
      return false // o popup já mostra o erro
    }
  }

  async function apagarGasto(gasto: Gasto): Promise<boolean> {
    const chave = gasto.estado === 'Pendente' ? 'gastos.confirmarApagarPendente' : 'gastos.confirmarApagar'
    if (!(await confirmar(t(chave, { descricao: gasto.descricao })))) return false
    return correr(t('gastos.aApagar'), () => gastos.remover(gasto.id_gasto), t('gastos.apagado'))
  }

  /** Debita a conta. Um gasto previsto para mais tarde fica com a data de hoje. */
  async function efetuarGasto(gasto: Gasto, conta: Pick<Conta, 'nome'> | undefined): Promise<boolean> {
    const texto = t('gastos.confirmarEfetuar', {
      descricao: gasto.descricao,
      valor: formatarDinheiro(gasto.valor, gasto.sigla_da_moeda),
      conta: conta?.nome ?? '—',
    })
    if (!(await confirmar(texto))) return false
    const hoje = dataHoje()
    const corpo = { estado: 'Efetuado', ...(gasto.data && gasto.data > hoje ? { data: hoje } : {}) }
    return correr(t('gastos.aEfetuar'), () => gastos.atualizar(gasto.id_gasto, corpo), t('gastos.efetuado'))
  }

  return { apagarGasto, efetuarGasto }
}
