<script setup lang="ts">
const { offlineEmparelhado } = useEstadoConexao()
const { t } = useI18n()
</script>

<template>
  <div class="aplicacao">
    <NavApp />
    <ConfirmacaoModal />
    <InstalarPwa />
    <AtualizacaoDisponivel />
    <AvisoSincronizacao />

    <div v-if="offlineEmparelhado" class="aviso-offline" role="status">
      {{ t('layout.semInternet') }}
    </div>

    <main class="conteudo">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.aviso-offline {
  max-width: 48rem;
  margin: 0.75rem auto 0;
  padding: 0.5rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--aviso);
  border-radius: 10px;
  font-size: 0.9rem;
}
</style>
