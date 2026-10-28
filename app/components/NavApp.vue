<script setup lang="ts">
import { bloquearAgora, existePassword } from '~/utils/desbloqueio'

type Seccao = { rotulo: string; to: string; icone: string }

const route = useRoute()

const seccoes: Seccao[] = [
  { rotulo: 'Painel', to: '/', icone: '📊' },
  { rotulo: 'Plano', to: '/planos', icone: '📅' },
  { rotulo: 'Contas', to: '/contas', icone: '🏦' },
  { rotulo: 'Gastos', to: '/gastos', icone: '💸' },
  { rotulo: 'Rendimentos', to: '/rendimentos', icone: '💰' },
  { rotulo: 'Desafios', to: '/desafios', icone: '🎯' },
  { rotulo: 'Segurança', to: '/seguranca', icone: '🔒' },
  { rotulo: 'Backup', to: '/backup', icone: '💾' },
  { rotulo: 'Conexão', to: '/conexao', icone: '🔗' },
  { rotulo: 'Informação', to: '/informacao', icone: 'ℹ️' },
]

const aberto = ref(false)
const topoRef = ref<HTMLElement | null>(null)

// Fechar o painel sempre que muda de página.
watch(
  () => route.fullPath,
  () => {
    aberto.value = false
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

/** Bloqueia a app (exige o PIN para voltar a entrar). */
async function bloquear() {
  aberto.value = false
  const definida = await existePassword()
  if (definida) {
    await bloquearAgora()
    await navigateTo('/entrar')
  } else {
    await navigateTo('/seguranca')
  }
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

        <button class="menu__link menu__link--botao" type="button" @click="atualizar">
          <span aria-hidden="true">🔄</span>
          <span>Atualizar</span>
        </button>

        <button class="menu__link menu__link--botao" type="button" @click="bloquear">
          <span aria-hidden="true">🔒</span>
          <span>Bloquear</span>
        </button>
      </nav>
    </div>
  </header>
</template>
