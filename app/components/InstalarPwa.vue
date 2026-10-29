<script setup lang="ts">
const { t } = useI18n()
const { visivel, mostrarInstrucaoIos, instalar } = useInstalarPwa()
</script>

<template>
  <div v-if="visivel || mostrarInstrucaoIos" class="instalar" role="complementary">
    <div class="instalar__texto">
      <strong>{{ t('pwa.instalarApp') }}</strong>
      <span v-if="mostrarInstrucaoIos" class="fraco">
        {{ t('pwa.instrucaoIos') }}
      </span>
      <span v-else class="fraco">{{ t('pwa.funcionaOffline') }}</span>
    </div>
    <button v-if="visivel" class="btn btn--primario" type="button" @click="instalar">
      {{ t('pwa.instalar') }}
    </button>
  </div>
</template>

<style scoped>
.instalar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  max-width: 48rem;
  margin: 0.75rem auto 0;
  padding: 0.6rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--primaria);
  border-radius: 10px;
}

.instalar__texto {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

@media (max-width: 480px) {
  .instalar {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
