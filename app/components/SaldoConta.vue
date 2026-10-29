<script setup lang="ts">
import type { Conta } from '~/types/dominio'

const { t } = useI18n()

defineProps<{
  conta: Conta | null | undefined
}>()
</script>

<template>
  <small v-if="conta" class="saldo-conta">
    <span class="saldo-conta__rotulo">{{ t('comum.saldo') }}:</span>{{ ' ' }}
    <span
      class="saldo-conta__valor"
      :class="conta.valor >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'"
    >{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
  </small>
</template>
