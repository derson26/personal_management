<script setup lang="ts">
import type { Desafio, ValorBasePorMoeda } from '~/types/dominio'

const { data: lista } = await useFetch<Desafio[]>('/api/recursos/desafios')
const { data: valorBase } = await useFetch<{ moedas: ValorBasePorMoeda[] }>('/api/valor-base')

const moedas = computed(() => valorBase.value?.moedas ?? [])

function desafioDe(sigla: string): Desafio | null {
  return (lista.value ?? []).find((desafio) => desafio.sigla_da_moeda === sigla) ?? null
}
</script>

<template>
  <p v-if="!moedas.length" class="aviso aviso--info">
    Ainda não há contas Poupança ou de investimento para simular.
    <NuxtLink to="/contas/inserir">Cria uma conta</NuxtLink>.
  </p>

  <SimuladorJuros
    v-for="grupo in moedas"
    :key="grupo.sigla_da_moeda"
    :moeda="grupo.moeda"
    :sigla="grupo.sigla_da_moeda"
    :desafio="desafioDe(grupo.sigla_da_moeda)"
    :base="grupo.valor_base"
    :contas="grupo.contas"
  />
</template>
