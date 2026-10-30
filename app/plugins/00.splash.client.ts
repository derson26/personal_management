/**
 * Ecrã de carregamento global no arranque (splash).
 *
 * É mostrado assim que o JavaScript corre — antes do worker/SQLite WASM
 * inicializar (que acontece no middleware `entrar.global.ts`, antes da primeira
 * renderização). A app remove-o quando monta (em `app.vue`).
 *
 * Nomeado `00-…` para correr antes dos restantes plugins (o `conexao.client.ts`
 * faz chamadas ao worker/rede).
 */
export default defineNuxtPlugin(() => {
  const splash = document.createElement('div')
  splash.className = 'splash'
  splash.setAttribute('role', 'status')
  splash.setAttribute('aria-label', 'A carregar')
  splash.innerHTML = `
    <div class="splash__marca">
      <span class="splash__logo" aria-hidden="true">💼</span>
      <strong>Personal Management</strong>
      <span class="splash__spinner" aria-hidden="true"></span>
    </div>
  `
  document.body.appendChild(splash)
})
