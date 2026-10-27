<script setup lang="ts">
const { visivel, mostrarInstrucaoIos, instalar } = useInstalarPwa()
</script>

<template>
  <div v-if="visivel || mostrarInstrucaoIos" class="instalar" role="complementary">
    <div class="instalar__texto">
      <strong>Instala a app</strong>
      <span v-if="mostrarInstrucaoIos" class="fraco">
        No iPhone/iPad, toca em Partilhar e escolhe "Adicionar ao ecrã principal".
      </span>
      <span v-else class="fraco">Funciona offline e abre como uma aplicação normal.</span>
    </div>
    <button v-if="visivel" class="btn btn--primario" type="button" @click="instalar">
      Instalar a app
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
