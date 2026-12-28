<script setup lang="ts">
import type { Conta } from '~/types/dominio'

const { t } = useI18n()

const props = defineProps<{
  conta: Conta | null | undefined
  /** Transferência pendente em edição: a sua própria reserva não conta. */
  excetoPendente?: number | null
}>()
const { reservado, disponivel } = useReservado(() => props.excetoPendente)
</script>

<template>
  <small v-if="conta" class="saldo-conta">
    <span class="saldo-conta__rotulo">{{ t('comum.saldo') }}:</span>{{ ' ' }}
    <span
      class="saldo-conta__valor"
      :class="conta.valor >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'"
    >{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
    <span v-if="reservado(conta.id_conta)" class="saldo-conta__disponivel" data-testid="saldo-disponivel">
      {{ t('contas.disponivel') }}:
      <strong :class="disponivel(conta) >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'">{{ formatarDinheiro(disponivel(conta), conta.sigla_da_moeda) }}</strong>
      · {{ t('contas.reservadoPendente', { valor: formatarDinheiro(reservado(conta.id_conta), conta.sigla_da_moeda) }) }}
    </span>
  </small>
</template>

<style scoped>
.saldo-conta__disponivel {
  display: block;
}
</style>
