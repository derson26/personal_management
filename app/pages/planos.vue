<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('planos.titulo')} — Personal Management`) })

const itens = computed(() => [
  { rotulo: t('comum.ver'), to: '/planos' },
  { rotulo: t('comum.inserir'), to: '/planos/inserir' },
  { rotulo: t('comum.reforcar'), to: '/planos/reforcar' },
  { rotulo: t('comum.analise'), to: '/planos/analise' },
])
</script>

<template>
  <section>
    <h1>{{ t('planos.titulo') }}</h1>
    <p class="fraco">
      {{ t('planos.descricao') }}
    </p>
  </section>

  <SubNav :itens="itens" />

  <NuxtPage />
</template>
