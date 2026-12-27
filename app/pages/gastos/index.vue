<script setup lang="ts">
/**
 * Gastos: resumo + lista. O painel compacto (com Análise e Inserir gasto no
 * cabeçalho e o PDF no menu «⋯») tem a única barra de filtros (moeda, plano,
 * conta, tipo e subtipo); a lista por baixo segue-a. O detalhe completo (média,
 * maior gasto, orçado, tabelas por tipo e subtipo) fica na Análise de Gastos.
 */
const plano = usePlanoGastos()
const ano = useAnoPlanos('gastos')
const conta = ref<string | number>('')
const tipo = ref('')
const subtipo = ref('')
</script>

<template>
  <PainelGastos v-model:conta="conta" v-model:tipo="tipo" v-model:subtipo="subtipo" pagina="lista" />
  <div class="painel-lista">
    <GastosLista :mes="plano || undefined" :ano="ano" :conta="conta" :tipo="tipo" :subtipo="subtipo" com-painel filtros-externos />
  </div>
</template>
