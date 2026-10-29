<script setup lang="ts">
import type { Desafio } from '~/types/dominio'

const { t } = useI18n()

const { data: lista } = useDados<Desafio>('desafios')
const { moedas } = useValorBase()

function desafioDe(sigla: string): Desafio | null {
  return (lista.value ?? []).find((desafio) => desafio.sigla_da_moeda === sigla) ?? null
}
</script>

<template>
  <p v-if="!moedas.length" class="aviso aviso--info">
    {{ t('desafios.semContasSimular') }}
    <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>.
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
