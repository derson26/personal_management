<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('contas.titulo') }}</h1>
    <p class="fraco">
      {{ t('contas.descricao') }}
    </p>
  </section>

  <NuxtPage />
</template>
