<script setup lang="ts">
/**
 * Rendimentos: resumo + lista. O painel compacto (com Análise e Inserir
 * rendimento no cabeçalho e o PDF no menu «⋯») tem a única barra de filtros
 * (moeda, plano, conta e tipo); a lista por baixo segue-a. O detalhe completo
 * (tabelas por categoria, tipo e conta) fica na Análise de Rendimentos.
 */
const plano = usePlanoRendimentos()
const conta = ref<string | number>('')
const tipo = ref('')
</script>

<template>
  <PainelRendimentos v-model:conta="conta" v-model:tipo="tipo" pagina="lista" />
  <div class="painel-lista">
    <RendimentosLista :mes="plano || undefined" :conta="conta" :tipo="tipo" com-painel filtros-externos />
  </div>
</template>
