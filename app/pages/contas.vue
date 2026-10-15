<script setup lang="ts">
useHead({ title: 'Contas — Personal Management' })
</script>

<template>
  <section>
    <h1>Contas bancárias</h1>
    <p class="fraco">
      O saldo é atualizado pelos gastos e rendimentos; editar o valor serve para corrigir o saldo.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/contas' },
      { rotulo: 'Inserir', to: '/contas/inserir' },
    ]"
  />

  <NuxtPage />
</template>
