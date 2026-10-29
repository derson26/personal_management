<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('rendimentos.titulo')} — Personal Management`) })

const itens = computed(() => [
  { rotulo: t('comum.ver'), to: '/rendimentos' },
  { rotulo: t('comum.inserir'), to: '/rendimentos/inserir' },
  { rotulo: t('comum.analise'), to: '/rendimentos/analise' },
])
</script>

<template>
  <section>
    <h1>{{ t('rendimentos.titulo') }}</h1>
    <p class="fraco">
      {{ t('rendimentos.descricao') }}
    </p>
  </section>

  <SubNav :itens="itens" />

  <NuxtPage />
</template>
