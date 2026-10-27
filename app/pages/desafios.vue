<script setup lang="ts">
import { ehContaPoupancaOuInvestimento } from '~/utils/dominio'
import type { Conta } from '~/types/dominio'

useHead({ title: 'Desafios — Personal Management' })

// Os desafios dependem da base poupada/investida: sem contas Poupança/Investimento,
// os botões Ver / Inserir / Simular ficam desativados.
const { data: contas } = useDados<Conta>('contas')
const temPoupancas = computed(() => (contas.value ?? []).some(ehContaPoupancaOuInvestimento))
</script>

<template>
  <section>
    <h1>Desafios financeiros</h1>
    <p class="fraco">
      Define uma percentagem alvo e uma data de maturidade. O sistema calcula a duração, o
      valor de retorno e o total no vencimento, a partir do valor poupado/investido atual.
    </p>
    <p v-if="!temPoupancas" class="aviso aviso--info">
      Cria primeiro uma conta Poupança ou de investimento para usar os desafios.
      <NuxtLink to="/contas/inserir">Criar conta</NuxtLink>.
    </p>
  </section>

  <SubNav
    :itens="[
      { rotulo: 'Ver', to: '/desafios', disabled: !temPoupancas },
      { rotulo: 'Inserir', to: '/desafios/inserir', disabled: !temPoupancas },
      { rotulo: 'Simular', to: '/desafios/simular', disabled: !temPoupancas },
    ]"
  />

  <NuxtPage />
</template>
