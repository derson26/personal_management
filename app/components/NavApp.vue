<script setup lang="ts">
import { bloquearApp } from '~/utils/desbloqueio'
import { LINGUAS, type Lingua } from '~/i18n'
import type { ChaveMensagem } from '~/i18n'

type Seccao = { rotulo: ChaveMensagem; to: string; icone: string }

const { t, lingua, definirLingua } = useI18n()
const route = useRoute()

const seccoes: Seccao[] = [
  { rotulo: 'nav.painel', to: '/', icone: '📊' },
  { rotulo: 'nav.plano', to: '/planos', icone: '📅' },
  { rotulo: 'nav.contas', to: '/contas', icone: '🏦' },
  { rotulo: 'nav.gastos', to: '/gastos', icone: '💸' },
  { rotulo: 'nav.rendimentos', to: '/rendimentos', icone: '💰' },
  { rotulo: 'nav.desafios', to: '/desafios', icone: '🎯' },
  { rotulo: 'nav.backup', to: '/backup', icone: '💾' },
  { rotulo: 'nav.conexao', to: '/conexao', icone: '🔗' },
  { rotulo: 'nav.informacao', to: '/informacao', icone: 'ℹ️' },
]

const aberto = ref(false)
const segurancaAberto = ref(false)
const linguaAberto = ref(false)
const topoRef = ref<HTMLElement | null>(null)
const { oculto, repor } = useScrollOcultar()

/** Rótulo do atalho de bloqueio conforme a plataforma. */
const rotuloAtalho = computed(() =>
  typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac') ? '⌘L' : 'Ctrl+L',
)

// Fechar o painel sempre que muda de página.
watch(
  () => route.fullPath,
  () => {
    aberto.value = false
    segurancaAberto.value = false
    linguaAberto.value = false
    repor()
  },
)

// Fechar ao clicar fora do cabeçalho (menu hambúrguer).
function aoClicarFora(evento: MouseEvent) {
  if (aberto.value && topoRef.value && !topoRef.value.contains(evento.target as Node)) {
    aberto.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', aoClicarFora)
})

onUnmounted(() => {
  document.removeEventListener('click', aoClicarFora)
})

function estaAtiva(to: string): boolean {
  return to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`)
}

/** Recarrega a app (as PWAs não têm botão nativo de refresh). */
function atualizar() {
  window.location.reload()
}

async function bloquear() {
  aberto.value = false
  segurancaAberto.value = false
  await bloquearApp()
}

function escolherLingua(nova: Lingua) {
  definirLingua(nova)
  linguaAberto.value = false
}
</script>

<template>
  <header ref="topoRef" class="topo" :class="{ 'topo--oculto': oculto }">
    <div class="topo__linha">
      <NuxtLink to="/" class="topo__marca">
        <strong>{{ t('marca.nome') }}</strong>
        <span>{{ t('marca.tagline') }}</span>
      </NuxtLink>

      <button
        class="topo__botao"
        type="button"
        aria-controls="menu-principal"
        :aria-expanded="aberto"
        @click="aberto = !aberto"
      >
        <span aria-hidden="true">{{ aberto ? '✕' : '☰' }}</span>
        <span>{{ t('nav.menu') }}</span>
      </button>

      <nav
        id="menu-principal"
        class="menu"
        :class="{ 'menu--aberto': aberto }"
        :aria-label="t('nav.menu')"
      >
        <NuxtLink
          v-for="seccao in seccoes"
          :key="seccao.to"
          :to="seccao.to"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
        >
          <span aria-hidden="true">{{ seccao.icone }}</span>
          <span>{{ t(seccao.rotulo) }}</span>
        </NuxtLink>

        <!-- Segurança (com sub-menu) -->
        <button
          class="menu__link menu__link--botao"
          type="button"
          :aria-expanded="segurancaAberto"
          @click="segurancaAberto = !segurancaAberto"
        >
          <span aria-hidden="true">🔒</span>
          <span>{{ t('nav.seguranca') }}</span>
          <span class="menu__seta" :class="{ 'menu__seta--aberta': segurancaAberto }" aria-hidden="true">▾</span>
        </button>

        <div v-if="segurancaAberto" class="menu__submenu">
          <NuxtLink class="menu__link" to="/seguranca">
            <span aria-hidden="true">🔑</span>
            <span>{{ t('nav.definirPin') }}</span>
          </NuxtLink>
          <button class="menu__link menu__link--botao" type="button" @click="bloquear">
            <span aria-hidden="true">🔒</span>
            <span>{{ t('nav.bloquear') }}</span>
            <span class="menu__atalho" aria-hidden="true">{{ rotuloAtalho }}</span>
          </button>
        </div>

        <button class="menu__link menu__link--botao" type="button" @click="atualizar">
          <span aria-hidden="true">🔄</span>
          <span>{{ t('nav.atualizar') }}</span>
        </button>

        <!-- Língua (com sub-menu) -->
        <button
          class="menu__link menu__link--botao"
          type="button"
          :aria-expanded="linguaAberto"
          @click="linguaAberto = !linguaAberto"
        >
          <span aria-hidden="true">🌐</span>
          <span>{{ t('nav.lingua') }}</span>
          <span class="menu__seta" :class="{ 'menu__seta--aberta': linguaAberto }" aria-hidden="true">▾</span>
        </button>

        <div v-if="linguaAberto" class="menu__submenu">
          <button
            v-for="opcao in LINGUAS"
            :key="opcao.codigo"
            class="menu__link menu__link--botao"
            :class="{ 'menu__link--ativo': opcao.codigo === lingua }"
            type="button"
            @click="escolherLingua(opcao.codigo)"
          >
            <span aria-hidden="true">{{ opcao.bandeira }}</span>
            <span>{{ opcao.nome }}</span>
          </button>
        </div>
      </nav>
    </div>
  </header>
</template>
