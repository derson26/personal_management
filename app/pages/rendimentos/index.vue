<script setup lang="ts">
/**
 * Rendimentos: o painel dos rendimentos (o mesmo da Análise, com Análise e
 * Inserir rendimento no cabeçalho) e, por baixo, a lista com os filtros de conta
 * e tipo; o mês é o do plano escolhido no painel.
 */
const plano = usePlanoRendimentos()
</script>

<template>
  <PainelRendimentos pagina="lista" />
  <div class="painel-lista">
    <RendimentosLista :mes="plano || undefined" com-painel />
  </div>
</template>
