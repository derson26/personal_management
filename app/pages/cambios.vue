<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('cambios.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('cambios.titulo') }}</h1>
    <p class="fraco">{{ t('cambios.descricao') }}</p>
  </section>

  <NuxtPage />
</template>
