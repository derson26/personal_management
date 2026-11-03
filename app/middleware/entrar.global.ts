/**
 * Sem conta (sessão nunca iniciada neste dispositivo, ou expirada) vai para
 * /entrar. A página Informação fica sempre acessível.
 */
export default defineNuxtRouteMiddleware((destino) => {
  if (import.meta.server) return
  if (destino.path === '/entrar' || destino.path === '/informacao') return
  const { conta } = useConta()
  if (!conta.value) return navigateTo('/entrar')
})
