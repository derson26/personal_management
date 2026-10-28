<script setup lang="ts">
useHead({ title: 'Gastos — Personal Management' })
</script>

<template>
  <section>
    <h1>Gastos</h1>
    <p class="fraco">
      Cada gasto debita a conta escolhida; se o saldo não chegar, a base de dados recusa.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/gastos' },
      { rotulo: 'Inserir', to: '/gastos/inserir' },
      { rotulo: 'Análise', to: '/gastos/analise' },
    ]"
  />

  <NuxtPage />
</template>
