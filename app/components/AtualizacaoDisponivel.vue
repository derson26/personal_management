<script setup lang="ts">
const { t } = useI18n()
const { $pwa } = useNuxtApp()
const aAtualizar = ref(false)

/** Aplica a nova versão (service worker em espera) e recarrega a página. */
async function atualizar() {
  aAtualizar.value = true
  try {
    await $pwa?.updateServiceWorker(true)
  } finally {
    aAtualizar.value = false
  }
}
</script>

<template>
  <div v-if="$pwa?.needRefresh" class="atualizacao" role="status">
    <div class="atualizacao__texto">
      <strong>{{ t('pwa.atualizacaoDisponivel') }}</strong>
      <span class="fraco">{{ t('pwa.funcionaOffline') }}</span>
    </div>
    <div class="atualizacao__acoes">
      <button class="btn btn--primario" type="button" :disabled="aAtualizar" @click="atualizar">
        {{ aAtualizar ? t('pwa.aAtualizar') : t('pwa.atualizar') }}
      </button>
      <button class="btn btn--link" type="button" @click="$pwa?.cancelPrompt()">
        {{ t('comum.fechar') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.atualizacao {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  max-width: 48rem;
  margin: 0.75rem auto 0;
  padding: 0.6rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--ok);
  border-radius: 10px;
}

.atualizacao__texto {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.atualizacao__acoes {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: none;
}

@media (max-width: 480px) {
  .atualizacao {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
