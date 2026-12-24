<script setup lang="ts">
/** Campo «Estado» (Pendente/Efetuado) dos formulários de gastos e de transferências. */
import type { EstadoLancamento } from '~/types/dominio'

defineProps<{ id: string; nota: string }>()
const estado = defineModel<EstadoLancamento>({ required: true })
const { t } = useI18n()
</script>

<template>
  <div class="campo">
    <label :for="id">{{ t('estado.rotulo') }}</label>
    <select :id="id" v-model="estado">
      <option value="Efetuado">{{ t('estado.efetuado') }}</option>
      <option value="Pendente">{{ t('estado.pendente') }}</option>
    </select>
    <small v-if="estado === 'Pendente'" class="fraco" :data-testid="`${id}-nota`">{{ nota }}</small>
  </div>
</template>
