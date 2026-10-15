<script setup lang="ts">
useHead({ title: 'Desafios — Personal Management' })
</script>

<template>
  <section>
    <h1>Desafios financeiros</h1>
    <p class="fraco">
      Define um objetivo, o esforço mensal e o horizonte temporal. O progresso compara o saldo
      acumulado com o objetivo final.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/desafios' },
      { rotulo: 'Inserir', to: '/desafios/inserir' },
    ]"
  />

  <NuxtPage />
</template>
