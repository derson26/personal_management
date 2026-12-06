<script setup lang="ts">
/**
 * Banda de cabeçalho do «painel das contas» (Análise de Contas e Análise
 * integrada), como a do PDF: título, subtítulo e, à direita, um destaque (ex.:
 * o n.º de contas). O slot leva as ações (Ver contas, Descarregar PDF, Imprimir).
 */
defineProps<{ titulo: string; subtitulo?: string; direita?: string }>()
</script>

<template>
  <header class="painel-cabecalho" data-testid="painel-cabecalho">
    <div class="painel-cabecalho__topo">
      <div class="painel-cabecalho__texto">
        <h2 class="painel-cabecalho__titulo">{{ titulo }}</h2>
        <p v-if="subtitulo" class="painel-cabecalho__subtitulo">{{ subtitulo }}</p>
      </div>
      <strong v-if="direita" class="painel-cabecalho__direita" data-testid="painel-cabecalho-direita">{{ direita }}</strong>
    </div>
    <div v-if="$slots.default" class="painel-cabecalho__acoes">
      <slot />
    </div>
  </header>
</template>
