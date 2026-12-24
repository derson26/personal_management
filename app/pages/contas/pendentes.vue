<script setup lang="ts">
/** Transferências pendentes de todas as contas (menu Finanças › Contas › Pendente). */
import type { Conta, TransferenciaPendente } from '~/types/dominio'

const { t } = useI18n()
useHead({ title: computed(() => `${t('contas.pendentesTitulo')} — Personal Management`) })

const { data: contas } = useDados<Conta>('contas')
const { data: pendentes, refresh, pending } = useDados<TransferenciaPendente>('transferencias-pendentes')
</script>

<template>
  <section class="cartao" data-testid="contas-pendentes">
    <h2>{{ t('contas.pendentesTitulo') }}</h2>
    <p class="fraco">{{ t('contas.pendentesDescricao') }}</p>

    <Carregando v-if="pending && !pendentes" />
    <TransferenciasPendentes
      v-else-if="pendentes?.length"
      :pendentes="pendentes"
      :contas="contas ?? []"
      @mudou="refresh"
    />
    <p v-else class="vazio" data-testid="pendentes-vazio">{{ t('contas.semPendentes') }}</p>

    <div class="acoes pendentes__rodape">
      <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.pendentes__rodape {
  margin-top: var(--espaco-3);
}
</style>
