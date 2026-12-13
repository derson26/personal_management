import { aoMudarProgresso, iniciarProgresso } from '~/utils/progresso'

/**
 * Ecrã de carregamento global no arranque (splash): anel que gira com a
 * percentagem ao centro.
 *
 * O HTML vem já no `index.html` (`app/spa-loading-template.html`), para
 * aparecer antes de o JavaScript carregar; aqui (se ainda não existir) cria-se
 * e liga-se ao progresso global (`app/utils/progresso.ts`), que o plugin
 * `conta.client.ts` faz avançar (abrir a fotografia, descarregar a nova).
 * A app remove-o quando monta (em `app.vue`).
 *
 * Nomeado `00-…` para correr antes dos restantes plugins.
 */
const HTML_SPLASH = `
  <div class="splash__marca">
    <span class="splash__logo" aria-hidden="true">💼</span>
    <strong>Personal Management</strong>
    <span class="anel anel--grande" aria-hidden="true">
      <svg class="anel__svg" viewBox="0 0 48 48">
        <circle class="anel__fundo" cx="24" cy="24" r="21" />
        <circle class="anel__valor" cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" />
      </svg>
      <span class="anel__pct" data-testid="splash-pct">0%</span>
    </span>
  </div>
`

export default defineNuxtPlugin(() => {
  let splash = document.querySelector<HTMLElement>('.splash')
  if (!splash) {
    splash = document.createElement('div')
    splash.className = 'splash'
    splash.setAttribute('role', 'progressbar')
    splash.setAttribute('aria-label', 'A carregar')
    splash.setAttribute('aria-valuemin', '0')
    splash.setAttribute('aria-valuemax', '100')
    splash.dataset.testid = 'splash'
    splash.innerHTML = HTML_SPLASH
    document.body.appendChild(splash)
  }
  const valor = splash.querySelector<SVGCircleElement>('.anel__valor')
  const pct = splash.querySelector<HTMLElement>('.anel__pct')
  const elemento = splash

  // O JavaScript já carregou: começa nos 5%.
  iniciarProgresso(null, 5)
  const parar = aoMudarProgresso(({ valor: v }) => {
    if (!elemento.isConnected) {
      parar()
      return
    }
    const inteiro = Math.round(v)
    valor?.setAttribute('stroke-dashoffset', String(100 - v))
    if (pct) pct.textContent = `${inteiro}%`
    elemento.setAttribute('aria-valuenow', String(inteiro))
  })
})
