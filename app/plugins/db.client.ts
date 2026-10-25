import * as db from '~/db/cliente'

declare global {
  interface Window {
    __db?: typeof db
  }
}

// Exposição apenas em desenvolvimento (tree-shaken na produção) para validação
// da camada local. Será removida quando a migração estiver completa.
export default defineNuxtPlugin(() => {
  if (import.meta.dev) {
    window.__db = db
  }
})
