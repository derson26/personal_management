<script setup lang="ts">
useHead({ title: 'Plano — Personal Management' })
</script>

<template>
  <section>
    <h1>Plano financeiro</h1>
    <p class="fraco">
      Um plano por mês, com a moeda e a divisão em necessidades, lazer e poupança.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/planos' },
      { rotulo: 'Inserir', to: '/planos/inserir' },
      { rotulo: 'Reforçar', to: '/planos/reforcar' },
      { rotulo: 'Análise', to: '/planos/analise' },
    ]"
  />

  <NuxtPage />
</template>
