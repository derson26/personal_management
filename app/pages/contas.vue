<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.titulo')} — Personal Management`) })

const itens = computed(() => [
  { rotulo: t('comum.ver'), to: '/contas' },
  { rotulo: t('comum.inserir'), to: '/contas/inserir' },
  { rotulo: t('comum.depositoTransferencia'), to: '/contas/movimentar' },
  { rotulo: t('comum.analise'), to: '/contas/analise' },
])
</script>

<template>
  <section>
    <h1>{{ t('contas.titulo') }}</h1>
    <p class="fraco">
      {{ t('contas.descricao') }}
    </p>
  </section>

  <SubNav :itens="itens" />

  <NuxtPage />
</template>
