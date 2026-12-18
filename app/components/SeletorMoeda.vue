<script setup lang="ts">
/**
 * Seletor «Moeda: EUR | USD» (só aparece com planos ou contas em mais do que
 * uma moeda). A página mostra apenas os dados da moeda escolhida.
 */
const { t } = useI18n()
const { siglas, sigla, escolher } = useMoedaAtiva()
</script>

<template>
  <div v-if="siglas.length > 1" class="seletor-moeda" data-testid="seletor-moeda">
    <span class="seletor-moeda__rotulo">{{ t('comum.moeda') }}</span>
    <div class="filtros" role="group" :aria-label="t('comum.moeda')">
      <button
        v-for="s in siglas"
        :key="s"
        type="button"
        class="btn btn--pequeno"
        :class="{ 'filtros__item--ativo': s === sigla }"
        :aria-pressed="s === sigla"
        @click="escolher(s)"
      >
        {{ s }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Seletor de moeda (um plano por mês e por moeda). */
.seletor-moeda {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--espaco-2);
  margin: 0 0 var(--espaco-3);
}

.seletor-moeda__rotulo {
  color: var(--texto-fraco);
  font-size: var(--letra-xs);
  font-weight: 600;
}
</style>
