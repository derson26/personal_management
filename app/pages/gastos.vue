<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('gastos.titulo')} — Personal Management`) })

const itens = computed(() => [
  { rotulo: t('comum.ver'), to: '/gastos' },
  { rotulo: t('comum.inserir'), to: '/gastos/inserir' },
  { rotulo: t('comum.analise'), to: '/gastos/analise' },
])
</script>

<template>
  <section>
    <h1>{{ t('gastos.titulo') }}</h1>
    <p class="fraco">
      {{ t('gastos.descricao') }}
    </p>
  </section>

  <SubNav :itens="itens" />

  <NuxtPage />
</template>
