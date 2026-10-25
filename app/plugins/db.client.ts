import { consultar, executar, salvar } from '~/db/cliente'

declare global {
  interface Window {
    __db?: {
      consultar: typeof consultar
      executar: typeof executar
      salvar: typeof salvar
    }
  }
}

// Exposição apenas em desenvolvimento (tree-shaken na produção) para validação
// da camada local (Fase 0). Será removida quando `useRecursos` passar a usar o worker.
export default defineNuxtPlugin(() => {
  if (import.meta.dev) {
    window.__db = { consultar, executar, salvar }
  }
})
