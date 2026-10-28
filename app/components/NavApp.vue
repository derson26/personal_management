<script setup lang="ts">
import { bloquearApp } from '~/utils/desbloqueio'

type Seccao = { rotulo: string; to: string; icone: string }

const route = useRoute()

const seccoes: Seccao[] = [
  { rotulo: 'Painel', to: '/', icone: '📊' },
  { rotulo: 'Plano', to: '/planos', icone: '📅' },
  { rotulo: 'Contas', to: '/contas', icone: '🏦' },
  { rotulo: 'Gastos', to: '/gastos', icone: '💸' },
  { rotulo: 'Rendimentos', to: '/rendimentos', icone: '💰' },
  { rotulo: 'Desafios', to: '/desafios', icone: '🎯' },
  { rotulo: 'Backup', to: '/backup', icone: '💾' },
  { rotulo: 'Conexão', to: '/conexao', icone: '🔗' },
  { rotulo: 'Informação', to: '/informacao', icone: 'ℹ️' },
]

const aberto = ref(false)
const segurancaAberto = ref(false)
const topoRef = ref<HTMLElement | null>(null)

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
</script>

<template>
  <header ref="topoRef" class="topo">
    <div class="topo__linha">
      <NuxtLink to="/" class="topo__marca">
        <strong>Personal Management</strong>
        <span>Gestão financeira pessoal</span>
      </NuxtLink>

      <button
        class="topo__botao"
        type="button"
        aria-controls="menu-principal"
        :aria-expanded="aberto"
        @click="aberto = !aberto"
      >
        <span aria-hidden="true">{{ aberto ? '✕' : '☰' }}</span>
        <span>Menu</span>
      </button>

      <nav
        id="menu-principal"
        class="menu"
        :class="{ 'menu--aberto': aberto }"
        aria-label="Navegação principal"
      >
        <NuxtLink
          v-for="seccao in seccoes"
          :key="seccao.to"
          :to="seccao.to"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
        >
          <span aria-hidden="true">{{ seccao.icone }}</span>
          <span>{{ seccao.rotulo }}</span>
        </NuxtLink>

        <!-- Segurança (com sub-menu) -->
        <button
          class="menu__link menu__link--botao"
          type="button"
          :aria-expanded="segurancaAberto"
          @click="segurancaAberto = !segurancaAberto"
        >
          <span aria-hidden="true">🔒</span>
          <span>Segurança</span>
          <span class="menu__seta" :class="{ 'menu__seta--aberta': segurancaAberto }" aria-hidden="true">▾</span>
        </button>

        <div v-if="segurancaAberto" class="menu__submenu">
          <NuxtLink class="menu__link" to="/seguranca">
            <span aria-hidden="true">🔑</span>
            <span>Definir / alterar PIN</span>
          </NuxtLink>
          <button class="menu__link menu__link--botao" type="button" @click="bloquear">
            <span aria-hidden="true">🔒</span>
            <span>Bloquear</span>
            <span class="menu__atalho" aria-hidden="true">{{ rotuloAtalho }}</span>
          </button>
        </div>

        <button class="menu__link menu__link--botao" type="button" @click="atualizar">
          <span aria-hidden="true">🔄</span>
          <span>Atualizar</span>
        </button>
      </nav>
    </div>
  </header>
</template>
