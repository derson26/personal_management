<script setup lang="ts">
const { offline } = useEstadoConexao()
const { t } = useI18n()
</script>

<template>
  <div class="aplicacao">
    <NavApp />
    <ConfirmacaoModal />
    <InstalarPwa />

    <div v-if="offline" class="aviso-offline" role="status">
      {{ t('layout.semInternet') }}
    </div>

    <main class="conteudo">
      <slot />
    </main>
  </div>
</template>

<style scoped>
/* ---------- Conteúdo ---------- */

.conteudo {
  max-width: 48rem;
  margin: 0 auto;
  padding: var(--espaco-4) var(--espaco-4) 3rem;
  display: flex;
  flex-direction: column;
  gap: var(--espaco-4);
}

@media (min-width: 768px) {
  .conteudo {
    padding: var(--espaco-5) var(--espaco-5) 4rem;
  }
}


.aviso-offline {
  max-width: 48rem;
  margin: 0.75rem auto 0;
  padding: 0.5rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--aviso);
  border-radius: 10px;
  font-size: var(--letra-md);
}
</style>
