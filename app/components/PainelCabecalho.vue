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

<style scoped>
.painel-cabecalho {
  background: linear-gradient(135deg, #1c3357, #24406b);
  border: 1px solid #2e4a78;
  border-radius: var(--raio);
  padding: var(--espaco-4) var(--espaco-4);
  color: #fff;
  box-shadow: var(--sombra);
}

.painel-cabecalho__topo {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--espaco-3);
}

.painel-cabecalho__titulo {
  font-size: var(--letra-xl);
  margin: 0;
  overflow-wrap: anywhere;
}

.painel-cabecalho__subtitulo {
  margin: var(--espaco-1) 0 0;
  color: #cbd6e8;
  font-size: var(--letra-md);
}

.painel-cabecalho__direita {
  white-space: nowrap;
  font-size: var(--letra-md);
}

.painel-cabecalho__acoes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--espaco-2);
  margin-top: var(--espaco-3);
}
</style>
