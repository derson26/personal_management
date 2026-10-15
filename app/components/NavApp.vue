<script setup lang="ts">
const route = useRoute()

const ligacoes = [
  { caminho: '/', rotulo: 'Painel', icone: '📊' },
  { caminho: '/planos', rotulo: 'Plano', icone: '📅' },
  { caminho: '/contas', rotulo: 'Contas', icone: '🏦' },
  { caminho: '/gastos', rotulo: 'Gastos', icone: '💸' },
  { caminho: '/rendimentos', rotulo: 'Rendimentos', icone: '💰' },
  { caminho: '/desafios', rotulo: 'Desafios', icone: '🎯' },
  { caminho: '/seguranca', rotulo: 'Segurança', icone: '🔒' },
]
</script>

<template>
  <nav class="nav">
    <NuxtLink
      v-for="ligacao in ligacoes"
      :key="ligacao.caminho"
      :to="ligacao.caminho"
      class="nav__item"
      :class="{ 'nav__item--ativo': route.path === ligacao.caminho }"
    >
      <span aria-hidden="true">{{ ligacao.icone }}</span>
      <span>{{ ligacao.rotulo }}</span>
    </NuxtLink>
  </nav>
</template>
