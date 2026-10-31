import { salvar } from '~/db/cliente'

/**
 * Garante que as escritas debounced na camada de dados são persistidas no OPFS
 * quando a tab vai para segundo plano (o browser pode suspender a página e
 * descartar os timers pendentes). Um `salvar()` força o flush imediato.
 */
export default defineNuxtPlugin(() => {
  if (import.meta.server) return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      salvar().catch(() => {})
    }
  })
})
