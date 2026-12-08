/**
 * Plano escolhido no painel dos gastos (`mes_ano`; vazio = todos os planos),
 * partilhado pela página Gastos e pela Análise de Gastos.
 */
export const usePlanoGastos = () => useState('pm.gastos.plano', () => '')
