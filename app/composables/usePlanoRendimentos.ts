/**
 * Plano escolhido no painel dos rendimentos (`mes_ano`; vazio = todos os planos),
 * partilhado pela página Rendimentos e pela Análise de Rendimentos.
 */
export const usePlanoRendimentos = () => useState('pm.rendimentos.plano', () => '')
