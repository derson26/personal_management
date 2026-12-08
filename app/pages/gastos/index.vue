<script setup lang="ts">
/**
 * Gastos: o painel dos gastos (o mesmo da Análise, com Análise e Inserir gasto no
 * cabeçalho) e, por baixo, a lista com os filtros de conta, tipo e subtipo; o mês
 * é o do plano escolhido no painel.
 */
const plano = usePlanoGastos()
</script>

<template>
  <PainelGastos pagina="lista" />
  <div class="painel-lista">
    <GastosLista :mes="plano || undefined" com-painel />
  </div>
</template>
