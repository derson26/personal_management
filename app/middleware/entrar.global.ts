import { baseAcessivel, existePassword } from '~/utils/desbloqueio'

/**
 * Bloqueio de sessão + proteção de escrita:
 * - páginas de escrita (inserir/movimentar/reforçar) exigem PIN: sem PIN
 *   redireciona para /seguranca (definir); com PIN mas bloqueado, para /entrar.
 * - restantes páginas: se existe PIN e a sessão está bloqueada, vai para /entrar.
 */
export default defineNuxtRouteMiddleware(async (destino) => {
  if (import.meta.server) return
  if (destino.path === '/entrar' || destino.path === '/seguranca') return

  const ehEscrita = /(inserir|movimentar|reforcar)/.test(destino.path)
  const definida = await existePassword()

  if (ehEscrita && !definida) {
    // Guarda o destino para, depois de definir o PIN, voltar à página de escrita.
    return navigateTo(`/seguranca?redirect=${encodeURIComponent(destino.fullPath)}`)
  }

  if (definida && !(await baseAcessivel())) {
    return navigateTo('/entrar')
  }
})
