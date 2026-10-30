<script setup lang="ts">
const { t } = useI18n()

defineProps<{ rotulo?: string }>()
</script>

<template>
  <div class="carregando" role="status" aria-live="polite">
    <span class="carregando__spinner" aria-hidden="true"></span>
    <span>{{ rotulo ?? t('comum.aCarregar') }}</span>
  </div>
</template>
