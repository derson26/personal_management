<script setup lang="ts">
/** Botão «Adicionar aos Lembretes» de um card (`useAdicionarLembrete`). */
defineProps<{ adicionado: boolean }>()
const emit = defineEmits<{ adicionar: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    class="btn btn--pequeno"
    type="button"
    data-testid="adicionar-lembrete"
    :disabled="adicionado"
    :title="adicionado ? t('lembretes.jaAdicionado') : ''"
    @click="emit('adicionar')"
  >
    <Icone nome="sino" /> {{ t('lembretes.adicionar') }}
  </button>
</template>
