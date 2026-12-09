<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()

/** Em `/contas` o título já está no cabeçalho do painel: não o repete por cima. */
const comTitulo = computed(() => route.path.replace(/\/+$/, '') !== '/contas')

useHead({ title: computed(() => `${t('contas.titulo')} — Personal Management`) })
</script>

<template>
  <section v-if="comTitulo">
    <h1>{{ t('contas.titulo') }}</h1>
    <p class="fraco">
      {{ t('contas.descricao') }}
    </p>
  </section>

  <NuxtPage />
</template>
