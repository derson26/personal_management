/**
 * Remove service workers antigos ao correr em modo de desenvolvimento.
 *
 * Um build de produção (`npm run build`/`preview`) regista um service worker no
 * mesmo origin (`localhost:3000`). Ao voltar a `npm run dev`, esse service worker
 * antigo continua ativo (em dev o módulo PWA não é servido, logo não é removido)
 * e passa a servir o JavaScript/bundle desatualizado — causando "dados em falta
 * até fazer refresh". Este plugin desregista qualquer service worker em dev.
 */
export default defineNuxtPlugin(() => {
  if (!import.meta.dev) return
  if (!('serviceWorker' in navigator)) return

  navigator.serviceWorker.getRegistrations().then((registos) => {
    for (const registo of registos) void registo.unregister()
  })
})
