<script setup lang="ts">
/**
 * Análise de Gastos: o painel dos gastos (`PainelGastos`) e, por baixo, os cards
 * de cada gasto do plano escolhido, com Ver/Editar/Apagar.
 */
const { t } = useI18n()

useHead({ title: computed(() => `${t('gastos.analiseTitulo')} — Personal Management`) })

const plano = usePlanoGastos()
const ano = useAnoPlanos('gastos')
</script>

<template>
  <PainelGastos pagina="analise" />

  <div data-testid="analise-gastos-lista" class="painel-lista">
    <h3 class="painel-seccao">{{ t('gastos.listaGastos') }}</h3>
    <GastosLista so-lista :mes="plano || undefined" :ano="ano" />
  </div>
</template>
