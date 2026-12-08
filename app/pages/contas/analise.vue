<script setup lang="ts">
/** Análise de Contas: o painel das contas da moeda escolhida (`AnaliseContas`). */
const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.analiseTitulo')} — Personal Management`) })
</script>

<template>
  <AnaliseContas />
</template>
