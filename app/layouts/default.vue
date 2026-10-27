<script setup lang="ts">
const { somenteLeitura } = useEstadoConexao()
</script>

<template>
  <div class="aplicacao">
    <NavApp />
    <ConfirmacaoModal />
    <InstalarPwa />
    <AvisoSincronizacao />

    <div v-if="somenteLeitura" class="aviso-offline" role="status">
      Sem internet — modo só-leitura. A escrita fica disponível quando voltares a ter ligação.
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
