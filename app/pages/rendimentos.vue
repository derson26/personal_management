<script setup lang="ts">
useHead({ title: 'Rendimentos — Personal Management' })
</script>

<template>
  <section>
    <h1>Rendimentos</h1>
    <p class="fraco">
      Cada rendimento credita a conta escolhida. Reverter um rendimento é recusado se deixar a conta
      com saldo negativo.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/rendimentos' },
      { rotulo: 'Inserir', to: '/rendimentos/inserir' },
      { rotulo: 'Análise', to: '/rendimentos/analise' },
    ]"
  />

  <NuxtPage />
</template>
