<script setup lang="ts">
type ItemMenu = { rotulo: string; to: string }
type Seccao = { rotulo: string; to: string; icone: string; submenu?: ItemMenu[] }

const route = useRoute()

const seccoes: Seccao[] = [
  { rotulo: 'Painel', to: '/', icone: '📊' },
  {
    rotulo: 'Plano',
    to: '/planos',
    icone: '📅',
    submenu: [
      { rotulo: 'Ver', to: '/planos' },
      { rotulo: 'Inserir', to: '/planos/inserir' },
    ],
  },
  {
    rotulo: 'Contas',
    to: '/contas',
    icone: '🏦',
    submenu: [
      { rotulo: 'Ver', to: '/contas' },
      { rotulo: 'Inserir', to: '/contas/inserir' },
    ],
  },
  {
    rotulo: 'Gastos',
    to: '/gastos',
    icone: '💸',
    submenu: [
      { rotulo: 'Ver', to: '/gastos' },
      { rotulo: 'Inserir', to: '/gastos/inserir' },
    ],
  },
  {
    rotulo: 'Rendimentos',
    to: '/rendimentos',
    icone: '💰',
    submenu: [
      { rotulo: 'Ver', to: '/rendimentos' },
      { rotulo: 'Inserir', to: '/rendimentos/inserir' },
    ],
  },
  {
    rotulo: 'Desafios',
    to: '/desafios',
    icone: '🎯',
    submenu: [
      { rotulo: 'Ver', to: '/desafios' },
      { rotulo: 'Inserir', to: '/desafios/inserir' },
    ],
  },
  { rotulo: 'Segurança', to: '/seguranca', icone: '🔒' },
]

const aberto = ref(false)

// Fechar o painel mobile sempre que muda de página.
watch(
  () => route.fullPath,
  () => {
    aberto.value = false
  },
)

function estaAtiva(to: string): boolean {
  return to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`)
}
</script>

<template>
  <header class="topo">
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
        <div
          v-for="seccao in seccoes"
          :key="seccao.to"
          class="menu__grupo"
          :class="{ 'menu__grupo--ativo': estaAtiva(seccao.to) }"
        >
          <NuxtLink :to="seccao.to" class="menu__link">
            <span aria-hidden="true">{{ seccao.icone }}</span>
            <span>{{ seccao.rotulo }}</span>
          </NuxtLink>

          <ul v-if="seccao.submenu" class="menu__submenu">
            <li v-for="item in seccao.submenu" :key="item.to">
              <NuxtLink :to="item.to" class="menu__sublink">{{ item.rotulo }}</NuxtLink>
            </li>
          </ul>
        </div>
      </nav>
    </div>
  </header>
</template>
