/**
 * Sem conta (sessão nunca iniciada neste dispositivo, ou expirada) vai para
 * /entrar. As páginas Informação e Recuperar a password ficam sempre acessíveis.
 * Com uma password temporária (dada por um admin), só a página /conta abre
 * até a mudar. A página /admin só abre para admins (o servidor também o exige).
 */
export default defineNuxtRouteMiddleware((destino) => {
  if (import.meta.server) return
  if (destino.path === '/entrar' || destino.path === '/informacao' || destino.path === '/recuperar') return
  const { conta } = useConta()
  if (!conta.value) return navigateTo('/entrar')
  if (conta.value.utilizador.passwordTemporaria && destino.path !== '/conta') return navigateTo('/conta')
  if (destino.path === '/admin' && conta.value.utilizador.papel !== 'admin') return navigateTo('/')
})
