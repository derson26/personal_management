<script setup lang="ts">
/** Submenu de secção (Ver / Inserir). */
defineProps<{
  itens: { rotulo: string; to: string; disabled?: boolean }[]
}>()

const route = useRoute()

function estaAtivo(to: string): boolean {
  return route.path === to
}
</script>

<template>
  <nav class="subnav" aria-label="Ver ou inserir">
    <NuxtLink
      v-for="item in itens"
      :key="item.to"
      :to="item.to"
      class="subnav__item"
      :class="{
        'subnav__item--ativo': estaAtivo(item.to),
        'subnav__item--desativado': item.disabled,
      }"
      :aria-disabled="item.disabled || undefined"
      @click="item.disabled && $event.preventDefault()"
    >
      {{ item.rotulo }}
    </NuxtLink>
  </nav>
</template>
