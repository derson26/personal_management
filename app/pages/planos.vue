<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('planos.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('planos.titulo') }}</h1>
    <p class="fraco">
      {{ t('planos.descricao') }}
    </p>
  </section>

  <NuxtPage />
</template>
