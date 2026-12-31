<script setup lang="ts">
/** Campo «Adicionar aos Lembretes» (Sim/Não) ao inserir um gasto ou um rendimento. */
defineProps<{ id: string }>()
const lembrete = defineModel<boolean>({ required: true })
const { t } = useI18n()
</script>

<template>
  <div class="campo">
    <label :for="id">{{ t('lembretes.adicionar') }}</label>
    <select :id="id" v-model="lembrete">
      <option :value="false">{{ t('comum.nao') }}</option>
      <option :value="true">{{ t('comum.sim') }}</option>
    </select>
    <small v-if="lembrete" class="fraco" :data-testid="`${id}-nota`">{{ t('lembretes.adicionarNota') }}</small>
  </div>
</template>
