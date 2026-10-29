<script setup lang="ts">
import { ehContaPoupancaOuInvestimento } from '~/utils/dominio'
import type { Conta } from '~/types/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('desafios.titulo')} — Personal Management`) })

// Os desafios dependem da base poupada/investida: sem contas Poupança/Investimento,
// os botões Ver / Inserir / Simular ficam desativados.
const { data: contas } = useDados<Conta>('contas')
const temPoupancas = computed(() => (contas.value ?? []).some(ehContaPoupancaOuInvestimento))

const itens = computed(() => [
  { rotulo: t('comum.ver'), to: '/desafios', disabled: !temPoupancas.value },
  { rotulo: t('comum.inserir'), to: '/desafios/inserir', disabled: !temPoupancas.value },
  { rotulo: t('comum.simular'), to: '/desafios/simular', disabled: !temPoupancas.value },
])
</script>

<template>
  <section>
    <h1>{{ t('desafios.titulo') }}</h1>
    <p class="fraco">
      {{ t('desafios.descricao') }}
    </p>
    <p v-if="!temPoupancas" class="aviso aviso--info">
      {{ t('desafios.criarContaAntes') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarConta') }}</NuxtLink>.
    </p>
  </section>

  <SubNav :itens="itens" />

  <NuxtPage />
</template>
