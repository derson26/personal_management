<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('rendimentos.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('rendimentos.titulo') }}</h1>
    <p class="fraco">
      {{ t('rendimentos.descricao') }}
    </p>
  </section>

  <NuxtPage />
</template>
