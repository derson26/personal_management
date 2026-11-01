<script setup lang="ts">
import { bloquearApp } from '~/utils/desbloqueio'
import { LINGUAS, type Lingua } from '~/i18n'
import type { ChaveMensagem } from '~/i18n'

type Seccao = { rotulo: ChaveMensagem; to: string; icone: string }

const { t, lingua, definirLingua } = useI18n()
const route = useRoute()

// Submenu "Inserir".
const inserir: Seccao[] = [
  { rotulo: 'nav.plano', to: '/planos/inserir', icone: '📅' },
  { rotulo: 'nav.contas', to: '/contas/inserir', icone: '🏦' },
  { rotulo: 'nav.rendimentos', to: '/rendimentos/inserir', icone: '💰' },
  { rotulo: 'nav.gastos', to: '/gastos/inserir', icone: '💸' },
  { rotulo: 'nav.desafios', to: '/desafios', icone: '🎯' },
]

// Submenu "Ver".
const ver: Seccao[] = [
  { rotulo: 'nav.plano', to: '/planos', icone: '📅' },
  { rotulo: 'nav.contas', to: '/contas', icone: '🏦' },
  { rotulo: 'nav.rendimentos', to: '/rendimentos', icone: '💰' },
  { rotulo: 'nav.gastos', to: '/gastos', icone: '💸' },
  { rotulo: 'nav.desafios', to: '/desafios', icone: '🎯' },
]

// Submenu "Segurança" (ligações; o botão "Bloquear" é adicionado no template).
const seguranca: Seccao[] = [
  { rotulo: 'nav.conexao', to: '/conexao', icone: '🔗' },
  { rotulo: 'nav.backup', to: '/backup', icone: '💾' },
  { rotulo: 'nav.definirPin', to: '/seguranca', icone: '🔑' },
]

const aberto = ref(false)
const inserirAberto = ref(false)
const verAberto = ref(false)
const segurancaAberto = ref(false)
const linguaAberto = ref(false)
const topoRef = ref<HTMLElement | null>(null)

/** Rótulo do atalho de bloqueio conforme a plataforma. */
const rotuloAtalho = computed(() =>
  typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac') ? '⌘L' : 'Ctrl+L',
)

function fecharTudo() {
  aberto.value = false
  inserirAberto.value = false
  verAberto.value = false
  segurancaAberto.value = false
  linguaAberto.value = false
}

// Fechar o painel sempre que muda de página.
watch(() => route.fullPath, fecharTudo)

// Fechar ao clicar fora do cabeçalho (menu hambúrguer).
function aoClicarFora(evento: MouseEvent) {
  if (aberto.value && topoRef.value && !topoRef.value.contains(evento.target as Node)) {
    fecharTudo()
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
  fecharTudo()
  await bloquearApp()
}

function escolherLingua(nova: Lingua) {
  definirLingua(nova)
  linguaAberto.value = false
}
</script>

<template>
  <header ref="topoRef" class="topo">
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
        <!-- Idioma (submenu) -->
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

        <!-- Painel -->
        <NuxtLink
          to="/"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva('/') }"
          @click="fecharTudo"
        >
          <span aria-hidden="true">📊</span>
          <span>{{ t('nav.painel') }}</span>
        </NuxtLink>

        <!-- Inserir (submenu) -->
        <button
          class="menu__link menu__link--botao"
          type="button"
          :aria-expanded="inserirAberto"
          @click="inserirAberto = !inserirAberto"
        >
          <span aria-hidden="true">➕</span>
          <span>{{ t('nav.inserir') }}</span>
          <span class="menu__seta" :class="{ 'menu__seta--aberta': inserirAberto }" aria-hidden="true">▾</span>
        </button>

        <div v-if="inserirAberto" class="menu__submenu">
          <NuxtLink
            v-for="seccao in inserir"
            :key="seccao.to"
            :to="seccao.to"
            class="menu__link"
            :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
            @click="fecharTudo"
          >
            <span aria-hidden="true">{{ seccao.icone }}</span>
            <span>{{ t(seccao.rotulo) }}</span>
          </NuxtLink>
        </div>

        <!-- Ver (submenu) -->
        <button
          class="menu__link menu__link--botao"
          type="button"
          :aria-expanded="verAberto"
          @click="verAberto = !verAberto"
        >
          <span aria-hidden="true">👁️</span>
          <span>{{ t('nav.ver') }}</span>
          <span class="menu__seta" :class="{ 'menu__seta--aberta': verAberto }" aria-hidden="true">▾</span>
        </button>

        <div v-if="verAberto" class="menu__submenu">
          <NuxtLink
            v-for="seccao in ver"
            :key="seccao.to"
            :to="seccao.to"
            class="menu__link"
            :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
            @click="fecharTudo"
          >
            <span aria-hidden="true">{{ seccao.icone }}</span>
            <span>{{ t(seccao.rotulo) }}</span>
          </NuxtLink>
        </div>

        <!-- Segurança (submenu) -->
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
          <NuxtLink
            v-for="seccao in seguranca"
            :key="seccao.to"
            :to="seccao.to"
            class="menu__link"
            :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
            @click="fecharTudo"
          >
            <span aria-hidden="true">{{ seccao.icone }}</span>
            <span>{{ t(seccao.rotulo) }}</span>
          </NuxtLink>
          <button class="menu__link menu__link--botao" type="button" @click="bloquear">
            <span aria-hidden="true">🔒</span>
            <span>{{ t('nav.bloquear') }}</span>
            <span class="menu__atalho" aria-hidden="true">{{ rotuloAtalho }}</span>
          </button>
        </div>

        <!-- Atualizar -->
        <button class="menu__link menu__link--botao" type="button" @click="atualizar">
          <span aria-hidden="true">🔄</span>
          <span>{{ t('nav.atualizar') }}</span>
        </button>

        <!-- Informação -->
        <NuxtLink
          to="/informacao"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva('/informacao') }"
          @click="fecharTudo"
        >
          <span aria-hidden="true">ℹ️</span>
          <span>{{ t('nav.informacao') }}</span>
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>
