/**
 * Ano escolhido no filtro «Ano» («AAAA»; vazio = todos os anos), partilhado pelas
 * páginas da mesma secção (a lista e a análise) e independente entre secções.
 */
export const useAnoPlanos = (seccao: 'planos' | 'gastos' | 'rendimentos') =>
  useState(`pm.${seccao}.ano`, () => '')
