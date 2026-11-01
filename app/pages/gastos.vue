<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('gastos.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('gastos.titulo') }}</h1>
    <p class="fraco">
      {{ t('gastos.descricao') }}
    </p>
  </section>

  <NuxtPage />
</template>
