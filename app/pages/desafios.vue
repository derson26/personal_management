<script setup lang="ts">
useHead({ title: 'Desafios — Personal Management' })
</script>

<template>
  <section>
    <h1>Desafios financeiros</h1>
    <p class="fraco">
      Define uma percentagem alvo e uma data de maturidade. O sistema calcula a duração, o
      valor de retorno e o total no vencimento, a partir do valor poupado/investido atual.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/desafios' },
      { rotulo: 'Inserir', to: '/desafios/inserir' },
      { rotulo: 'Simular', to: '/desafios/simular' },
    ]"
  />

  <NuxtPage />
</template>
