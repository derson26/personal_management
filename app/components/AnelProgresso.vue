<script setup lang="ts">
/**
 * Anel de progresso: gira e mostra a percentagem ao centro. O mesmo desenho
 * do splash do arranque (`app/spa-loading-template.html`, classes `.anel*`).
 */
const props = withDefaults(defineProps<{ valor: number; grande?: boolean }>(), { grande: false })

const limitado = computed(() => Math.max(0, Math.min(100, props.valor)))
const inteiro = computed(() => Math.round(limitado.value))
</script>

<template>
  <span class="anel" :class="{ 'anel--grande': grande }" aria-hidden="true">
    <svg class="anel__svg" viewBox="0 0 48 48">
      <circle class="anel__fundo" cx="24" cy="24" r="21" />
      <circle
        class="anel__valor"
        cx="24"
        cy="24"
        r="21"
        pathLength="100"
        stroke-dasharray="100"
        :stroke-dashoffset="100 - limitado"
      />
    </svg>
    <span class="anel__pct" data-testid="anel-pct">{{ inteiro }}%</span>
  </span>
</template>
