<script setup lang="ts">
/**
 * Análise de Rendimentos: o painel dos rendimentos (`PainelRendimentos`) e, por
 * baixo, os cards de cada rendimento do plano escolhido (com o transferido do
 * plano anterior), com Ver/Editar/Apagar.
 */
const { t } = useI18n()

useHead({ title: computed(() => `${t('rendimentos.analiseTitulo')} — Personal Management`) })

const plano = usePlanoRendimentos()
const ano = useAnoPlanos('rendimentos')
</script>

<template>
  <PainelRendimentos pagina="analise" />

  <div data-testid="analise-rendimentos-lista" class="painel-lista">
    <h3 class="painel-seccao">{{ t('rendimentos.listaRendimentos') }}</h3>
    <RendimentosLista so-lista :mes="plano || undefined" :ano="ano" />
  </div>
</template>
