/**
 * Bloqueio simples (nível de UX): se existir password definida e a sessão do
 * browser ainda não estiver desbloqueada, envia para /entrar.
 */
export default defineNuxtRouteMiddleware(async (destino) => {
  if (import.meta.server) return
  if (destino.path === '/entrar') return
  if (estaDesbloqueada()) return

  const definida = await existePassword()
  if (!definida) return

  return navigateTo('/entrar')
})
